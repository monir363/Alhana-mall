

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  try {
    const { paymentId, accessToken } = req.body || {};
    const apiKey = process.env.PI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: "PI_API_KEY is missing in Vercel"
      });
    }

    if (!paymentId || typeof paymentId !== "string") {
      return res.status(400).json({
        success: false,
        error: "Valid paymentId is required"
      });
    }

    if (!accessToken) {
      return res.status(401).json({
        success: false,
        error: "Access token is required"
      });
    }

    // Verify the Pi access token
    const userResponse = await fetch(
      "https://api.minepi.com/v2/me",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    const userData = await userResponse.json().catch(() => ({}));

    if (!userResponse.ok || !userData.uid) {
      return res.status(401).json({
        success: false,
        error: "Pi user verification failed"
      });
    }

    // Approve payment
    const url =
      `https://api.minepi.com/v2/payments/${encodeURIComponent(paymentId)}/approve`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Key ${apiKey}`,
        "Content-Type": "application/json"
      }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("Pi approval error:", {
        status: response.status,
        data
      });

      return res.status(response.status).json({
        success: false,
        error: data
      });
    }

    return res.status(200).json({
      success: true,
      payment: data
    });

  } catch (error) {
    console.error("Approval error:", error.message);

    return res.status(500).json({
      success: false,
      error: "Internal approval error"
    });
  }
}
