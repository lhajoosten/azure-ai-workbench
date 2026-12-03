"""Expose optional loopback identity without making OAuth tokens a browser concern."""

from __future__ import annotations

import asyncio
from typing import Final

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from github_auth import CALLBACK_PATH, PENDING_TTL, GitHubAuth, OAuthError

NONCE_COOKIE: Final = "academy_github_nonce"
SESSION_COOKIE: Final = "academy_github_session"


def _callback_failure() -> HTMLResponse:
    """Avoid placing provider messages, authorization codes or state in the page."""
    return HTMLResponse(
        '<!doctype html><html lang="en"><title>GitHub sign-in did not complete</title>'
        "<h1>GitHub sign-in did not complete</h1>"
        "<p>The request may have expired, been cancelled, or used a different account.</p>"
        '<p><a href="/#workbench">Return to Workbench and try again</a></p></html>',
        status_code=400,
    )


def mount_github(app: FastAPI, auth: GitHubAuth | None) -> None:
    """Own only the identity routes; the existing local Git credentials stay separate."""

    @app.get("/api/github/status")
    def status(request: Request) -> JSONResponse:
        identity = auth.status(request.cookies.get(SESSION_COOKIE)) if auth else None
        return JSONResponse({"configured": auth is not None, "identity": identity})

    @app.post("/api/github/start")
    def start(request: Request) -> JSONResponse:
        if auth is None:
            return JSONResponse({"error": "github_not_configured"}, status_code=404)
        if request.headers.get("host") != f"127.0.0.1:{auth.config.port}":
            return JSONResponse({"error": "github_exact_loopback_required"}, status_code=403)
        try:
            grant = auth.start()
        except OAuthError as error:
            return JSONResponse({"error": error.code}, status_code=error.status)
        response = JSONResponse({"authorizationUrl": grant.authorization_url})
        # This HTTP cookie is intentionally loopback-only and unavailable to scripts.
        # Lax is required for the top-level return navigation from the GitHub origin.
        response.set_cookie(
            NONCE_COOKIE,
            grant.browser_nonce,
            max_age=PENDING_TTL,
            httponly=True,
            samesite="lax",
            path=CALLBACK_PATH,
        )
        return response

    @app.get(CALLBACK_PATH)
    async def callback(request: Request) -> Response:
        if auth is None or request.headers.get("host") != f"127.0.0.1:{auth.config.port}":
            return _callback_failure()
        params = request.query_params
        states, codes, errors = (
            params.getlist("state"),
            params.getlist("code"),
            params.getlist("error"),
        )
        nonce = request.cookies.get(NONCE_COOKIE)
        if len(states) != 1 or len(codes) + len(errors) != 1 or nonce is None:
            return _callback_failure()
        previous = request.cookies.get(SESSION_COOKIE)
        try:
            login = await asyncio.to_thread(
                auth.complete, states[0], nonce, codes[0] if codes else None, denied=bool(errors)
            )
        except OAuthError:
            response: Response = _callback_failure()
        else:
            auth.disconnect(previous)
            response = RedirectResponse("/#workbench", status_code=303)
            response.set_cookie(
                SESSION_COOKIE,
                login.session_id,
                max_age=login.expires_in,
                httponly=True,
                samesite="lax",
                path="/api/github",
            )
        response.delete_cookie(NONCE_COOKIE, path=CALLBACK_PATH, httponly=True, samesite="lax")
        return response

    @app.post("/api/github/disconnect")
    def disconnect(request: Request) -> JSONResponse:
        if auth:
            auth.disconnect(request.cookies.get(SESSION_COOKIE))
        response = JSONResponse({"identity": None})
        response.delete_cookie(SESSION_COOKIE, path="/api/github", httponly=True, samesite="lax")
        return response
