"""Loopback-to-Unix transport shim for Chromium inside a network-disabled container."""
import socket
import socketserver
import threading
from gateway import tunnel
from settings import SOCKET_PATH, CONNECT_TIMEOUT_SECONDS, MAX_TUNNELS


class RelayHandler(socketserver.BaseRequestHandler):
    """Forward raw proxy traffic to the separately enforced gateway policy."""

    def handle(self) -> None:
        """Open the read-only mounted Unix socket and relay until EOF or a bounded timeout."""
        try:
            with socket.socket(socket.AF_UNIX) as upstream:
                upstream.settimeout(CONNECT_TIMEOUT_SECONDS)
                self.request.settimeout(CONNECT_TIMEOUT_SECONDS)
                upstream.connect(SOCKET_PATH)
                tunnel(self.request, upstream)
        except OSError:
            pass


class RelayServer(socketserver.ThreadingTCPServer):
    """Bound loopback relay connections; the worker has no external network interface."""
    daemon_threads = True

    def __init__(self):
        """Bind an ephemeral IPv4 loopback port and reuse the gateway's thread bound."""
        self.slots = threading.BoundedSemaphore(MAX_TUNNELS)
        super().__init__(('127.0.0.1', 0), RelayHandler)

    def process_request(self, request, client_address) -> None:
        """Refuse excess relay connections before starting a new thread."""
        if not self.slots.acquire(blocking=False):
            request.close()
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            request.close()

    def process_request_thread(self, request, client_address) -> None:
        """Always release a relay slot when its handler finishes."""
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

    def handle_error(self, request, client_address) -> None:
        """Suppress traceback logging of proxy traffic or request state."""


class ProxyRelay:
    """Manage the private local relay for one browser worker."""

    def __enter__(self):
        """Start serving locally and return the HTTP proxy address for Chromium."""
        self.server = RelayServer()
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = 'http://127.0.0.1:' + str(self.server.server_address[1])
        return self

    def __exit__(self, *_):
        """Stop accepting traffic and close the local relay listener."""
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
