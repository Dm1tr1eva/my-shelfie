const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const { handleErrors } = require("./middleware/errors");

const authRouter = require("./routes/auth");
const booksRouter = require("./routes/books");
const seriesRouter = require("./routes/series");
const libraryRouter = require("./routes/library");
const yearGoalRouter = require("./routes/yearGoal");
const progressRouter = require("./routes/progress");
const statsRouter = require("./routes/stats");
const annotationsRouter = require("./routes/annotations");

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: "512kb" }));
app.use(cookieParser());

app.use("/api/auth", authRouter);
app.use("/api/books", booksRouter);
app.use("/api/series", seriesRouter);
app.use("/api/year-goal", yearGoalRouter);
app.use("/api/progress", progressRouter);
app.use("/api/stats", statsRouter);
app.use("/api/annotations", annotationsRouter);
app.use("/api", libraryRouter);

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use(handleErrors);

module.exports = app;
