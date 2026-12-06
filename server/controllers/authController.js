const authService = require("../services/authService");
const { registerSchema, loginSchema } = require("../validation/authSchemas");
const { validate } = require("../validation/validate");
const { toUserDto } = require("../dto/userDto");
const { setSessionCookie, clearSessionCookie } = require("../middleware/auth");

const ROOT_LABEL = "";

async function register(req, res) {
  const data = validate(registerSchema, req.body, ROOT_LABEL);

  const user = await authService.register(data);

  if (!user) {
    return res.status(409).json({ error: "User already exists" });
  }

  res.status(201).json(toUserDto(user));
}

async function login(req, res) {
  const credentials = validate(loginSchema, req.body, ROOT_LABEL);

  const session = await authService.logIn(credentials);

  if (!session) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  setSessionCookie(res, session.token);

  res.json(toUserDto(session.user));
}

function logout(req, res) {
  clearSessionCookie(res);
  res.status(204).end();
}

async function getMe(req, res) {
  if (!req.userId) {
    return res.json(null);
  }

  const user = await authService.getUser(req.userId);

  res.json(user ? toUserDto(user) : null);
}

module.exports = { register, login, logout, getMe };
