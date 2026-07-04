const http = require('http');
const tls = require('tls'); // Used for highly secure Upstream Bank/Acquirer connections
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = 8080;

// Mock Upstream Clearing House Processor Registry Database
const ISSUING_BANK_NETWORK = {
  '4111': { status: 'APPROVED', code: '00', availableFunds: 50000 }, // Simulated Visa Card Tier
  '5105': { status: 'DECLINED_INSUFFICIENT_FUNDS', code: '51', availableFunds: 5 }, // Simulated MasterCard Tier
};

/**
 * Core Financial Message Builder
 * Mimics generating a simplified ISO 8583 banking protocol bitmap payload packet
 */
function serializeISO8583Packet(cardNum, expiry, cvv, amountCents) {
  const transactionId = crypto.randomBytes(8).toString('hex').toUpperCase();
  const panPrefix = cardNum.substring(0, 4);
  
  // Real banking frameworks pack fields into precise byte lengths
  return {
    MTI: '0100', // Authorization Request Message Type Identifier
    Bitmap: '7224000000000000', // Field configuration map tracking included parameters
    Fields: {
      PrimaryAccountNumber: cardNum,
      ProcessingCode: '000000', // Standard Purchase Operation Index
      AmountTransaction: String(amountCents).padStart(12, '0'),
      TransmissionDateTime: new Date().toISOString(),
      SystemsTraceAuditNumber: Math.floor(100000 + Math.random() * 900000),
      ExpirationDate: expiry.replace('/', ''),
      CardVerificationValue: cvv,
      LocalTransactionReference: transactionId
    },
    PanPrefixIndex: panPrefix
  };
}

const server = http.createServer((req, res) => {
  // 1. Serve Native Hardware Terminal Payment Interface 
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    fs.readFile(path.join(__dirname, 'public', 'index.html'), (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        return res.end('Internal Core Server Fault');
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(data);
    });
  } 

  // 2. Direct Inbound Acquirer Transaction Switch Routing Endpoint
  else if (req.method === 'POST' && req.url === '/gateway/v1/authorize') {
    let rawChunks = '';

    req.on('data', chunk => { rawChunks += chunk.toString(); });
    req.on('end', () => {
      try {
        const { cardNumber, expiry, cvv, amount } = JSON.parse(rawChunks);

        // Sanity Validations
        if (!cardNumber || !expiry || !cvv || !amount) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Malformed payload structure.' }));
        }

        // Transform incoming raw money value to integer subunits (Cents) to completely avoid float point rounding glitches
        const amountInCents = Math.round(parseFloat(amount) * 100);

        // Build Bank Network-ready Message Context Block
        const bankIsoPacket = serializeISO8583Packet(cardNumber, expiry, cvv, amountInCents);

        // Real World Inter-Bank Routing Implementation Note:
        // Here, the gateway would spin up a raw TCP/TLS Socket using `tls.connect()` to a Tier 1 Acquirer 
        // Endpoint Core IP on a private dedicated line, pipe the payload frame data, and await standard responses.
        // example: const socket = tls.connect(PORT, 'processor.interbank.net', options, () => { socket.write(bankIsoPacket); });

        // Simulated Upstream Bank Network Switching response handling logic:
        const routeTarget = ISSUING_BANK_NETWORK[bankIsoPacket.PanPrefixIndex];

        if (!routeTarget) {
          res.writeHead(422, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            status: 'REJECTED',
            responseCode: '05',
            message: 'Unknown Card Routing Bin Interbank Routing Failure'
          }));
        }

        if (routeTarget.availableFunds >= amountInCents) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            status: 'SUCCESS',
            responseCode: '00', // Global Standard code for Successful Authorization
            transactionReference: bankIsoPacket.Fields.LocalTransactionReference,
            auditTrackingNumber: bankIsoPacket.Fields.SystemsTraceAuditNumber,
            timestamp: bankIsoPacket.Fields.TransmissionDateTime,
            message: 'Transaction Approved and Settlement Reserved.'
          }));
        } else {
          res.writeHead(402, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            status: 'DECLINED',
            responseCode: routeTarget.code,
            transactionReference: bankIsoPacket.Fields.LocalTransactionReference,
            message: 'Insufficient clear funds inside consumer ledger network pool.'
          }));
        }

      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Internal Switch Decryption/Processing Fault.', details: err.message }));
      }
    });
  } 
  
  else {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Endpoint Route Unmapped');
  }
});

server.listen(PORT, () => console.log(`Independent Custom Payment Gateway Active on Port ${PORT}`));
