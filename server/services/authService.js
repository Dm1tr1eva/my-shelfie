const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const userRepository = require("../repositories/userRepository");
const { SESSION_LIFETIME_SECONDS, SESSION_RENEWAL_AGE_SECONDS } = require("../constants/session");

const HASH_ROUNDS = 10;

function issueToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: SESSION_LIFETIME_SECONDS,
  });
}

async function readSession(token) {
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return null;
  }

  const { userId, iat } = payload;
  const isDueForRenewal = Math.floor(Date.now() / 1000) - iat > SESSION_RENEWAL_AGE_SECONDS;
  const renewedToken =
    isDueForRenewal && (await userRepository.findById(userId)) ? issueToken(userId) : null;

  return { userId, renewedToken };
}

async function register({ email, password, name }) {
  const existingUser = await userRepository.findByEmail(email);
  if (existingUser) return null;

  const passwordHash = await bcrypt.hash(password, HASH_ROUNDS);
  return userRepository.create({ email, passwordHash, name });
}

async function logIn({ email, password }) {
  const user = await userRepository.findByEmail(email);
  if (!user) return null;

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) return null;

  return { user, token: issueToken(user._id) };
}

async function getUser(userId) {
  return userRepository.findById(userId);
}

module.exports = { register, logIn, getUser, readSession };
