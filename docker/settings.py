"""Fixed, non-environment-overridable policy for the disposable verifier transport."""
from ipaddress import IPv6Network

SOCKET_PATH = '/egress/proxy.sock'
STATUS_PATH = '/egress/status.json'
ALLOWED_HOSTS = frozenset({'hashnode.com', 'cdn.hashnode.com'})
DENIED_IPV6_NETWORKS = (IPv6Network('64:ff9b::/96'), IPv6Network('64:ff9b:1::/48'))
MAX_HEADER_BYTES = 8192
MAX_TUNNELS = 64
CONNECT_TIMEOUT_SECONDS = 10
IDLE_TIMEOUT_SECONDS = 20
TUNNEL_TIMEOUT_SECONDS = 100
WORKER_DEADLINE_SECONDS = 100
GATEWAY_DEADLINE_SECONDS = 240
