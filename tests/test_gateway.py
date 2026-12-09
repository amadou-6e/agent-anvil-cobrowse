"""Network policy regression tests with generated authorities and mocked DNS/socket I/O."""
import socket
import unittest
from unittest.mock import patch, Mock
from gateway import destination, public_addresses, connect_public, ConnectHandler


class GatewayPolicyTests(unittest.TestCase):
    """Exercise the enforced authority and numeric-address boundary without external traffic."""

    def test_exact_https_authorities_only(self):
        """Reject alternate methods' destinations, ports, credentials, suffix tricks and literals."""
        self.assertEqual(destination('hashnode.com:443'), ('hashnode.com', 443))
        self.assertEqual(destination('cdn.hashnode.com:443'), ('cdn.hashnode.com', 443))
        for authority in ('github.com:443', 'hashnode.com:80', 'hashnode.com:444',
                          'hashnode.com.evil.example:443', 'user@hashnode.com:443',
                          'hashnode.com:443/path', 'hashnode.com:443?x=y',
                          '127.0.0.1:443', '[::1]:443', 'hashnode.com.:443'):
            with self.subTest(authority=authority), self.assertRaises(ValueError):
                destination(authority)

    def test_non_global_and_mixed_dns_answers_denied(self):
        """A single private, mapped-private, metadata, CGNAT or multicast answer denies all."""
        for address in ('127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.0.1',
                        '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1',
                        '::1', 'fc00::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1',
                        '64:ff9b::a00:1', '64:ff9b:1::a00:1', '2002:a00:1::',
                        '2001:0000:4136:e378:8000:63bf:3fff:fdd2'):
            answers = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('1.1.1.1', 443)),
                       (socket.AF_INET6 if ':' in address else socket.AF_INET,
                        socket.SOCK_STREAM, 6, '', (address, 443))]
            with self.subTest(address=address), patch('gateway.socket.getaddrinfo', return_value=answers), self.assertRaises(ValueError):
                public_addresses('hashnode.com', 443)

    def test_numeric_connect_does_not_resolve_again(self):
        """The upstream socket receives the exact checked numeric tuple, preventing rebinding."""
        answers = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('1.1.1.1', 443))]
        upstream = Mock()
        with patch('gateway.socket.getaddrinfo', return_value=answers) as dns, patch('gateway.socket.socket', return_value=upstream):
            self.assertIs(connect_public('hashnode.com', 443), upstream)
            dns.assert_called_once()
            upstream.connect.assert_called_once_with(('1.1.1.1', 443))

    def test_empty_dns_and_failed_upstream_are_failures(self):
        """No usable answer or connection must never open a tunnel."""
        with patch('gateway.socket.getaddrinfo', return_value=[]), self.assertRaises(ValueError):
            public_addresses('hashnode.com', 443)
        upstream = Mock()
        upstream.connect.side_effect = OSError('generated_failure')
        answers = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('1.1.1.1', 443))]
        with patch('gateway.socket.getaddrinfo', return_value=answers), patch('gateway.socket.socket', return_value=upstream), self.assertRaises(OSError):
            connect_public('hashnode.com', 443)
        upstream.close.assert_called_once()

    def test_bad_methods_and_oversize_headers_never_connect(self):
        """Exercise actual request handling so malformed requests cannot open upstream sockets."""
        for request in (b'GET http://hashnode.com/ HTTP/1.1\r\n\r\n',
                        b'CONNECT hashnode.com:443 HTTP/2\r\n\r\n',
                        b'CONNECT hashnode.com:443 HTTP/1.1\r\nX: ' + b'x' * 9000 + b'\r\n\r\n'):
            with self.subTest(size=len(request)):
                client, request_socket = socket.socketpair()
                try:
                    client.sendall(request)
                    server = Mock()
                    with patch('gateway.connect_public') as connect:
                        ConnectHandler(request_socket, None, server)
                    client.settimeout(1)
                    self.assertTrue(client.recv(4096).startswith(b'HTTP/1.1 403'))
                    connect.assert_not_called()
                    server.deny.assert_called_once()
                finally:
                    client.close()
                    request_socket.close()

    def test_tunnel_failure_does_not_inject_http_into_established_tls(self):
        """After CONNECT succeeds, a transport failure closes the tunnel without a 502 reply."""
        client, request_socket = socket.socketpair()
        try:
            client.sendall(b'CONNECT hashnode.com:443 HTTP/1.1\r\n\r\n')
            upstream = Mock()
            with patch('gateway.connect_public', return_value=upstream), patch('gateway.tunnel', side_effect=OSError('generated_timeout')):
                ConnectHandler(request_socket, None, Mock())
            request_socket.shutdown(socket.SHUT_WR)
            response = b''
            while True:
                chunk = client.recv(4096)
                if not chunk:
                    break
                response += chunk
            self.assertEqual(response, b'HTTP/1.1 200 Connection established\r\n\r\n')
        finally:
            client.close()
            request_socket.close()


if __name__ == '__main__':
    unittest.main()
