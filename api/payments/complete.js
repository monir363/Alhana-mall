export default async function handler(req, res) {
  try {
    const { paymentId, txid } = req.body;
    
const url = ["https:/", "api." + "minepi.com", "v2", "payments", paymentId, "complete"].join("/");

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: "Key " + process.env.PI_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ txid }),
    });

    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
