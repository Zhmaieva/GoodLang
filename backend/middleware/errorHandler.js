export function errorHandler(err, req, res, _next) {
    if (err.code === "AI_NOT_CONFIGURED" || err.code === "invalid_api_key") {
        const code = err.code === "invalid_api_key" ? "AI_AUTHENTICATION_FAILED" : err.code;
        // Upstream authentication errors can contain credential fragments.
        console.error(`${code}: check OPENAI_API_KEY in the server environment.`);
        return res.status(503).json({
            code,
            message: "Sentence generation is unavailable. Check the server's OpenAI configuration.",
        });
    }
    console.error(err.stack);
    console.log(`REQUEST FAILED: ${req.path}`);
    return res.status(500).json({message: "Something went wrong, please try again later."});
}
