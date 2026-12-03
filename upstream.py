"""Read bounded HTTP responses in both Flask and Cloudflare Workers."""

import sys
from urllib.error import HTTPError
from urllib.request import urlopen


def read_bytes(request, timeout, limit):
    if sys.platform != "emscripten":
        with urlopen(request, timeout=timeout) as response:
            return response.read(limit + 1)

    from js import AbortSignal, Object, fetch
    from pyodide.ffi import JsException, run_sync, to_js

    signal = AbortSignal.timeout(timeout * 1000)
    options = {
        "method": request.get_method(),
        "headers": dict(request.header_items()),
        "redirect": "manual" if request.has_header("Authorization") else "follow",
        "signal": signal,
    }
    if request.data is not None:
        options["body"] = request.data.decode("utf-8")

    try:
        response = run_sync(fetch(request.full_url, to_js(options, dict_converter=Object.fromEntries)))
        if not response.ok:
            raise HTTPError(request.full_url, response.status, response.statusText, None, None)
        if response.body is None:
            return b""
        reader = response.body.getReader()
        body = bytearray()
        while True:
            chunk = run_sync(reader.read())
            if chunk.done:
                return bytes(body)
            body.extend(chunk.value.to_bytes()[:limit + 1 - len(body)])
            if len(body) > limit:
                run_sync(reader.cancel())
                return bytes(body)
    except JsException as error:
        if signal.aborted:
            raise TimeoutError("Upstream request timed out") from error
        raise OSError("Upstream request failed") from error
