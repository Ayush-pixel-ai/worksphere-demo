// src/middleware/auth.js
const { CognitoJwtVerifier } = require("aws-jwt-verify");
const pool = require("../db/pool");

// Setup the verifier for AWS Cognito
const verifier = CognitoJwtVerifier.create({
  userPoolId: process.env.COGNITO_USER_POOL_ID || "us-east-1_example",
  tokenUse: "id", // Use 'id' token to get user profile information comfortably
  clientId: process.env.COGNITO_CLIENT_ID || "exampleClientId",
});

// Verifies JWT from Authorization header and attaches user to req.user
async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token provided. Please log in." });
  }
  const token = header.slice(7);
  try {
    // Verify the JWT via Cognito
    const payload = await verifier.verify(token);
    const email = payload.email || payload.username;
    
    // Fetch fresh user from DB to ensure they exist locally
    const { rows } = await pool.query(
      "SELECT id, name, email, role, avatar_url FROM users WHERE email = $1",
      [email]
    );
    if (!rows.length) return res.status(401).json({ error: "User not found. Please sync your account." });
    
    req.user = rows[0];
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token." });
  }
}

// Role-based access guard — use after authenticate()
// Usage: authorize("admin") or authorize("client", "admin")
function authorize(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${roles.join(" or ")}.`,
      });
    }
    next();
  };
}

module.exports = { authenticate, authorize };