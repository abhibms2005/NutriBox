exports.handler = async function (event) {
  // Only allow POST requests
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "Method not allowed" })
    };
  }

  // API key comes securely from Netlify
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        text: "",
        model: "",
        error: "missing-key",
        detail: "GEMINI_API_KEY is not configured in Netlify."
      })
    };
  }

  try {
    const { payload } = JSON.parse(event.body || "{}");

    if (!payload) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          text: "",
          model: "",
          error: "bad-request",
          detail: "Missing Gemini request payload."
        })
      };
    }

   // Try supported models in order
    const modelChain = [
        "gemini-3-flash-preview"
    ];

    let lastError = "unknown";
    let lastDetail = "";

    for (const modelName of modelChain) {
      const endpoint =
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;

      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify(payload)
        });

        let data;

        try {
          data = await response.json();
        } catch {
          data = {};
        }

        if (!response.ok) {
          const apiMessage =
            data?.error?.message || "Gemini API request failed.";

          if (response.status === 400) {
            lastError = "bad-request";
          } else if (
            response.status === 401 ||
            response.status === 403
          ) {
            lastError = "auth-failed";
          } else if (response.status === 404) {
            lastError = "model-unavailable";
          } else if (response.status === 429) {
            lastError = "quota-exceeded";
          } else if (response.status >= 500) {
            lastError = "server-error";
          } else {
            lastError = `http-${response.status}`;
          }

          lastDetail = apiMessage;
          continue;
        }

        const candidate = data?.candidates?.[0] || {};
        const parts = candidate?.content?.parts || [];

        const answer = parts
          .map(part => part.text || "")
          .join(" ")
          .trim();

        if (answer) {
          return {
            statusCode: 200,
            body: JSON.stringify({
              text: answer,
              model: modelName,
              error: "",
              detail: ""
            })
          };
        }

        lastError = "empty-response";
        lastDetail =
          `Gemini returned an empty response on ${modelName}.`;

      } catch (error) {
        lastError = "network-error";
        lastDetail =
          error?.message || "Unable to contact Gemini.";
      }
    }

    return {
      statusCode: 502,
      body: JSON.stringify({
        text: "",
        model: "",
        error: lastError,
        detail: lastDetail
      })
    };

  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        text: "",
        model: "",
        error: "server-error",
        detail:
          error?.message || "Unexpected server error."
      })
    };
  }
};