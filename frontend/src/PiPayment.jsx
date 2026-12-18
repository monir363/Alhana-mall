import React, { useState, useEffect } from 'react';
import axios from 'axios';

const BACKEND_URL = 'http://localhost:5000'; // Remplacer par votre URL HTTPS en production

export default function PiPayment() {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('');

  // 1. Initialisation du SDK Pi au chargement
  useEffect(() => {
    if (window.Pi) {
      // Mettre sandbox: false uniquement lors du passage sur le Mainnet
      window.Pi.init({ version: '2.0', sandbox: true });
    } else {
      setStatus('Veuillez ouvrir cette application dans le Pi Browser.');
    }
  }, []);

  // Gestion automatique des paiements restés bloqués
  const onIncompletePaymentFound = async (payment) => {
    console.log('Paiement incomplet détecté :', payment);
    try {
      await axios.post(`${BACKEND_URL}/api/payments/incomplete`, { payment });
      setStatus('Un ancien paiement bloqué a été résolu.');
    } catch (err) {
      console.error(err);
    }
  };

  // 2. Authentification de l'utilisateur
  const handleLogin = async () => {
    try {
      const scopes = ['username', 'payments'];
      const authResult = await window.Pi.authenticate(scopes, onIncompletePaymentFound);
      setUser(authResult.user);
      setStatus(`Connecté en tant que @${authResult.user.username}`);
    } catch (error) {
      console.error('Erreur authentification :', error);
      setStatus('Échec de la connexion avec Pi.');
    }
  };

  // 3. Déclenchement d'un paiement (User-to-App)
  const handlePayment = () => {
    if (!user) {
      setStatus('Veuillez d’abord vous connecter.');
      return;
    }

    const paymentData = {
      amount: 1.5, // Montant en Pi
      memo: 'Achat Article Test #101', // Description visible dans le wallet
      metadata: { orderId: '101', product: 'Premium' }, // Données internes
    };

    const callbacks = {
      // Phase I : Envoi au serveur pour approbation
      onReadyForServerApproval: async (paymentId) => {
        setStatus('Approbation par le serveur en cours...');
        await axios.post(`${BACKEND_URL}/api/payments/approve`, { paymentId });
      },

      // Phase III : Envoi au serveur après signature dans le Pi Wallet
      onReadyForServerCompletion: async (paymentId, txid) => {
        setStatus('Validation de la transaction sur la blockchain...');
        await axios.post(`${BACKEND_URL}/api/payments/complete`, { paymentId, txid });
        setStatus(`Paiement réussi ! ID Transaction : ${txid}`);
      },

      onCancel: (paymentId) => {
        setStatus('Paiement annulé par l’utilisateur.');
      },

      onError: (error, payment) => {
        console.error('Erreur paiement :', error);
        setStatus(`Erreur lors du paiement : ${error.message}`);
      },
    };

    window.Pi.createPayment(paymentData, callbacks);
  };

  return (
    <div style={{ padding: '20px', fontFamily: 'sans-serif', maxWidth: '400px', margin: 'auto' }}>
      <h2>Test Paiement Pi Network</h2>
      
      {!user ? (
        <button onClick={handleLogin} style={btnStyle}>
          Se connecter avec Pi
        </button>
      ) : (
        <div>
          <p>Bienvenue, <strong>@{user.username}</strong></p>
          <button onClick={handlePayment} style={btnStyle}>
            Payer 1.5 Pi
          </button>
        </div>
      )}

      {status && (
        <p style={{ marginTop: '15px', padding: '10px', background: '#f4f4f4', borderRadius: '5px' }}>
          {status}
        </p>
      )}
    </div>
  );
}

const btnStyle = {
  padding: '12px 20px',
  fontSize: '16px',
  backgroundColor: '#783a8c',
  color: '#fff',
  border: 'none',
  borderRadius: '8px',
  cursor: 'pointer',
  width: '100%',
};
