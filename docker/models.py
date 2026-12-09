"""Validated private messages for the disposable Docker browser worker."""
from typing import Any, Literal
from pydantic import BaseModel, Field


class WorkerRequest(BaseModel):
    """Private stdin request; never logged or included in ordinary diagnostics."""
    origin: str = Field(description="Approved Hashnode HTTPS origin or synthetic localhost origin.")
    state: dict[str, Any] = Field(repr=False, description="Sensitive Playwright cookie and origin storage state.")
    kind: Literal['synthetic', 'hashnode'] = Field(description="Supported read-only authentication verifier.")
    marker: str | None = Field(default=None, repr=False, description="Synthetic fixture's expected marker; absent for real providers.")


class WorkerResult(BaseModel):
    """Private stdout return; the controller removes state before persisting a report."""
    authenticated: bool = Field(description="All required browser authentication observations succeeded.")
    checkpoint: bool = Field(default=False, description="Provider displayed a browser security checkpoint.")
    state: dict[str, Any] | None = Field(default=None, repr=False, description="Sensitive refreshed state, returned only on success.")
    browser_version: str = Field(description="Actual Linux Chromium version used for verification.")
    elapsed_seconds: float = Field(description="Browser launch and authentication-check duration in seconds.")


class GatewayStatus(BaseModel):
    """Credential-free aggregate status shared with the local controller."""
    denied: int = Field(default=0, ge=0, description="Count of rejected proxy requests; contains no destinations or session data.")
