import { Router } from "express";
import { readFileSync } from "node:fs";
import { checkAnswer } from "../services/gemini.service.js";
import { db } from "../config/neon.js";
import { requireUser } from "../middlewares/require-user.middleware.js";

const router = Router();
const answerSheets = JSON.parse(
  readFileSync(new URL("../data/exam-answer-sheets.json", import.meta.url), "utf8")
);

router.post("/check", async (req, res) => {
  const { question, correctAnswer, userAnswer } = req.body;

  if (!question || !userAnswer) {
    return res.status(400).json({ error: "question and userAnswer are required" });
  }

  try {
    const result = await checkAnswer({
      question,
      correctAnswer,
      userAnswer: String(userAnswer).slice(0, 500),
    });
    res.json(result);
  } catch (err) {
    console.error("Gemini error:", err.status, err.message);
    res.status(err.status === 429 || err.status === 503 ? 502 : 500).json({
      error: err.status === 429 || err.status === 503
        ? "AI checker is temporarily unavailable"
        : "AI check failed",
    });
  }
});

router.post("/submit", requireUser, async (req, res) => {
  const {
    lessonId,
    identificationAnswers,
    multipleChoiceAnswers,
    essayQuestion,
    essayAnswer,
  } = req.body;

  const answerSheet = answerSheets[String(lessonId)];
  if (!answerSheet) {
    return res.status(404).json({ error: "Exam answer sheet not found" });
  }
  if (!Array.isArray(identificationAnswers) ||
      identificationAnswers.length !== answerSheet.identification.length ||
      !Array.isArray(multipleChoiceAnswers) ||
      multipleChoiceAnswers.length !== answerSheet.multipleChoice.length ||
      typeof essayAnswer !== "string" ||
      !essayAnswer.trim()) {
    return res.status(400).json({ error: "Complete exam answers are required" });
  }

  const normalize = (value) => String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ");

  const identificationCorrect = answerSheet.identification.map((expected, index) => {
    const answer = normalize(identificationAnswers[index]);
    const accepted = String(expected)
      .split(/\s*(?:\/|\bor\b)\s*/i)
      .some((option) => {
        const expectedAnswer = normalize(option);
        return answer === expectedAnswer ||
          (answer.length >= 4 && expectedAnswer.includes(answer));
      });
    return accepted;
  });
  const multipleChoiceCorrect = answerSheet.multipleChoice.map((expected, index) => {
    const answer = normalize(multipleChoiceAnswers[index]);
    return String(expected)
      .split(/\s*(?:\/|\bor\b)\s*/i)
      .some((option) => normalize(option) === answer);
  });

  let essayResult;
  try {
    essayResult = await checkAnswer({
      question: essayQuestion || "Read the student's essay response and judge it against the exam question.",
      correctAnswer: "",
      userAnswer: String(essayAnswer).slice(0, 2000),
    });
  } catch (err) {
    console.error("Essay Gemini error:", err.status, err.message);
    essayResult = {
      correct: false,
      feedback: "The AI checker could not review the essay, so it was not awarded essay points.",
    };
  }

  const identificationScore = identificationCorrect.filter(Boolean).length;
  const multipleChoiceScore = multipleChoiceCorrect.filter(Boolean).length;
  const essayScore = essayResult.correct ? 5 : 0;
  const score = identificationScore + multipleChoiceScore + essayScore;
  const total = answerSheet.identification.length + answerSheet.multipleChoice.length + 5;
  const passed = score === total;
  let client;
  try {
    client = await db.connect();
    await client.query('begin');
    await client.query(
      `insert into public.exam_attempts
       (user_id, lesson_id, identification_answers, multiple_choice_answers, essay_answer, score, total, passed)
       values ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8)`,
      [req.user.id, String(lessonId), JSON.stringify(identificationAnswers),
       JSON.stringify(multipleChoiceAnswers), String(essayAnswer).slice(0, 2000),
       score, total, passed]
    );
    if (passed) {
      await client.query(
        `insert into public.progress (user_id, lesson_id, completed, score, updated_at)
         values ($1, $2, true, $3, now())
         on conflict (user_id, lesson_id) do update
         set completed = true, score = excluded.score, updated_at = now()`,
        [req.user.id, String(lessonId), score]
      );
    }
    await client.query('commit');
  } catch (error) {
    if (client) {
      try {
        await client.query('rollback');
      } catch {}
    }
    console.error("Could not save exam attempt:", error);
    return res.status(500).json({
      error: "The exam was graded but its answers could not be saved.",
    });
  } finally {
    if (client) client.release();
  }

  res.json({
    passed,
    answersSaved: true,
    progressSaved: passed,
    score,
    total,
    identificationCorrect,
    multipleChoiceCorrect,
    essay: essayResult,
  });
});

router.get("/attempt/:lessonId", requireUser, async (req, res) => {
  const lessonNumber = Number(req.params.lessonId);
  if (!Number.isInteger(lessonNumber) || lessonNumber < 1 || lessonNumber > 40) {
    return res.status(400).json({ error: "lessonId must be between 1 and 40" });
  }
  try {
    const [attemptResult, passedResult] = await Promise.all([
      db.query(
        `select identification_answers, multiple_choice_answers, essay_answer, score, total, passed, created_at
         from public.exam_attempts
         where user_id = $1 and lesson_id = $2
         order by created_at desc
         limit 1`,
        [req.user.id, String(lessonNumber)]
      ),
      db.query(
        `select id from public.exam_attempts
         where user_id = $1 and lesson_id = $2 and passed = true
         limit 1`,
        [req.user.id, String(lessonNumber)]
      ),
    ]);
    res.json({
      attempt: attemptResult.rows[0] ?? null,
      lessonCompleted: passedResult.rows.length > 0,
    });
  } catch (error) {
    console.error("Could not load exam attempt:", error);
    return res.status(500).json({ error: "Could not load your saved exam answers." });
  }
});

export default router;