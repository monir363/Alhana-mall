
export default async function handler(req, res) {
  try {
    const { payment } = req.body;
    const paymentId = payment.identifier;
    const txid = payment.transaction && payment.transaction.txid;

    const endpoint = txid ? 'complete' : 'cancel';
    const body = txid ? JSON.stringify({ txid }) : undefined;
    const url = ["https:/", "api." + "minepi.com", "v2", "payments", paymentId, endpoint].join("/");


    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: "Key " + process.env.PI_API_KEY,
        'Content-Type': 'application/json',
      },
      body: body,
    });

    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
