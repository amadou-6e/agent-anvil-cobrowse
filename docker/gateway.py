"""Provider-only CONNECT gateway; receives no session state and never logs traffic."""
import ipaddress
import os
import select
import signal
import socket
import socketserver
import threading
import time
from urllib.parse import urlsplit
from models import GatewayStatus
from settings import (
    ALLOWED_HOSTS, DENIED_IPV6_NETWORKS, SOCKET_PATH, STATUS_PATH, MAX_HEADER_BYTES, MAX_TUNNELS,
    CONNECT_TIMEOUT_SECONDS, IDLE_TIMEOUT_SECONDS, TUNNEL_TIMEOUT_SECONDS,
    GATEWAY_DEADLINE_SECONDS,
)


def destination(authority: str) -> tuple[str, int]:
    """Return (host, 443) for a raw CONNECT authority on the exact allowlist.

    The authority must contain no credentials, path, alternate port or hostname
    decoration. Raise ValueError for a malformed or denied destination.
    """
    parsed = urlsplit('//' + authority)
    if (parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment
            or parsed.hostname not in ALLOWED_HOSTS or parsed.port != 443
            or authority.lower() != parsed.hostname + ':443'):
        raise ValueError('destination_denied')
    return parsed.hostname, 443


def public_addresses(host: str, port: int) -> list[tuple]:
    """Return numeric getaddrinfo records for the supplied approved host and port.

    Resolve once; reject all answers if any address is non-global, multicast or
    an IPv4 transition address. DNS failures propagate as OSError; policy failures
    raise ValueError. No upstream connection is opened here.
    """
    answers = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not answers:
        raise ValueError('destination_denied')
    for _, _, _, _, address in answers:
        ip = ipaddress.ip_address(address[0])
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if isinstance(ip, ipaddress.IPv6Address) and (ip.sixtofour or ip.teredo or any(ip in network for network in DENIED_IPV6_NETWORKS)):
            raise ValueError('destination_denied')
        if not ip.is_global or ip.is_multicast or ip.is_unspecified:
            raise ValueError('destination_denied')
    return answers


def connect_public(host: str, port: int) -> socket.socket:
    """Open a raw TCP socket for an authority already approved by destination().

    Resolve host/port through public_addresses(), then connect only to one of its
    checked numeric tuples. The caller owns the returned socket. Policy/DNS errors
    propagate; raise OSError if no upstream address connects.
    """
    answers = public_addresses(host, port)
    for family, kind, protocol, _, address in answers:
        upstream = socket.socket(family, kind, protocol)
        upstream.settimeout(CONNECT_TIMEOUT_SECONDS)
        try:
            upstream.connect(address)
            return upstream
        except OSError:
            upstream.close()
    raise OSError('upstream_unavailable')


def tunnel(left: socket.socket, right: socket.socket) -> None:
    """Copy left/right socket bytes until EOF or the idle/total deadline, returning None.

    Both sockets belong to the caller. Transport errors propagate as OSError;
    no HTTP response or traffic logging occurs after the tunnel is established.
    """
    deadline = time.monotonic() + TUNNEL_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        ready, _, _ = select.select([left, right], [], [], min(IDLE_TIMEOUT_SECONDS, max(0, deadline - time.monotonic())))
        if not ready:
            return
        for source in ready:
            data = source.recv(65536)
            if not data:
                return
            (right if source is left else left).sendall(data)


class Gateway(socketserver.ThreadingUnixStreamServer):
    """Bound concurrent tunnels and publish only aggregate, credential-free denial counts."""
    daemon_threads = True

    def __init__(self):
        """Create the private Unix listener and initialize its bounded shared counters."""
        self.slots = threading.BoundedSemaphore(MAX_TUNNELS)
        self.lock = threading.Lock()
        self.denied = 0
        super().__init__(SOCKET_PATH, ConnectHandler)
        os.chmod(SOCKET_PATH, 0o600)
        self.publish()

    def publish(self) -> None:
        """Atomically write aggregate status; never record authorities, URLs or tunnel bytes."""
        temporary = STATUS_PATH + '.tmp'
        with open(temporary, 'w', encoding='utf-8') as target:
            target.write(GatewayStatus(denied=self.denied).model_dump_json())
        os.chmod(temporary, 0o600)
        os.replace(temporary, STATUS_PATH)

    def deny(self) -> None:
        """Increment and persist the denial count under its writer lock."""
        with self.lock:
            self.denied += 1
            self.publish()

    def process_request(self, request, client_address) -> None:
        """Refuse excess connections instead of creating unbounded handler threads."""
        if not self.slots.acquire(blocking=False):
            request.close()
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            request.close()

    def process_request_thread(self, request, client_address) -> None:
        """Run a handler and always release its concurrency slot."""
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

    def handle_error(self, request, client_address) -> None:
        """Suppress socketserver tracebacks because they may contain private request data."""


class ConnectHandler(socketserver.BaseRequestHandler):
    """Accept only CONNECT for approved public HTTPS endpoints, with no TLS interception."""

    def handle(self) -> None:
        """Validate a bounded header then relay opaque bytes; send only fixed error messages."""
        upstream = None
        established = False
        try:
            self.request.settimeout(CONNECT_TIMEOUT_SECONDS)
            header = b''
            while b'\r\n\r\n' not in header:
                chunk = self.request.recv(1024)
                if not chunk or len(header) + len(chunk) > MAX_HEADER_BYTES:
                    raise ValueError('request_denied')
                header += chunk
            head, extra = header.split(b'\r\n\r\n', 1)
            method, authority, version = head.split(b'\r\n', 1)[0].decode('ascii').split(' ')
            if method != 'CONNECT' or version not in ('HTTP/1.0', 'HTTP/1.1'):
                raise ValueError('request_denied')
            host, port = destination(authority)
            upstream = connect_public(host, port)
            self.request.sendall(b'HTTP/1.1 200 Connection established\r\n\r\n')
            established = True
            if extra:
                upstream.sendall(extra)
            tunnel(self.request, upstream)
        except (ValueError, UnicodeError):
            self.server.deny()
            if not established:
                self.reply(b'HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n')
        except OSError:
            if not established:
                self.reply(b'HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n')
        finally:
            if upstream:
                upstream.close()

    def reply(self, data: bytes) -> None:
        """Best-effort fixed reply to a possibly disconnected client."""
        try:
            self.request.sendall(data)
        except OSError:
            pass


def main() -> None:
    """Serve the private socket until a hard lifetime expires, including after owner crashes."""
    signal.alarm(GATEWAY_DEADLINE_SECONDS)
    with Gateway() as server:
        server.serve_forever()


if __name__ == '__main__':
    main()
