"""Cloudflare entry point for the Flask API."""

from urllib.parse import urlsplit

from js import Object
from pyodide.ffi import to_js
from workers import Response, WorkerEntrypoint, wsgi

from app import app


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        if request.method == "POST" and urlsplit(request.url).path == "/api/molecule-search":
            key = request.headers.get("CF-Connecting-IP") or "local"
            result = await self.env.SEARCH_LIMITER.limit(to_js({"key": key}, dict_converter=Object.fromEntries))
            if not result.success:
                return Response(
                    '{"error":"搜索请求过多，请稍后再试。"}',
                    status=429,
                    headers={"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"},
                )
        return await wsgi.fetch(app, request, self.env)
