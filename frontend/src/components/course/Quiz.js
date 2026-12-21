"use client";
// Timed quiz / practice player. Scoring happens on the server.
import { useEffect, useState } from "react";
import { Flag, Timer } from "lucide-react";
import { Button, Badge, cx, useToast, Modal } from "@/components/ui";
import { api } from "@/lib/api";

export default function Quiz({ res, onDone, preview }) {
  const q = res.quiz || { questions: [] };
  const [started, setStarted] = useState(false);
  const [i, setI] = useState(0);
  const [ans, setAns] = useState({});
  const [review, setReview] = useState({});
  const [left, setLeft] = useState(q.durationSec || 300);
  const [result, setResult] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const toast = useToast();
  const submit = async (timedOut = false) => {
    setConfirm(false);
    if (preview) { toast.success("Preview only: answers are not submitted"); return; }
    try { const r = await api.post(`/student/quiz/${res.id}/submit`, { answers: ans, timedOut }); setResult(r); onDone(res.id); } catch (e) { toast.error(e); }
  };
  useEffect(() => {
    if (!started || result) return;
    if (left <= 0) { submit(true); return; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [started, left, result]); // eslint-disable-line react-hooks/exhaustive-deps

  if (result) return (
    <div className="bg-white text-black rounded-xl p-6" data-testid="quiz-result">
      <p className="font-heading text-2xl font-bold">Score {result.score}/{result.total} <span className="text-base text-grey">({result.accuracy}% accuracy)</span></p>
      {result.timedOut && <p className="text-sm text-amber-700">Time ran out — the quiz was submitted automatically.</p>}
      <div className="mt-4 space-y-3">{q.questions.map((qq, k) => { const r = result.results.find((x) => x.id === qq.id); return (
        <div key={qq.id} className={cx("rounded-lg border p-3 text-sm", r.correct ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50")}>
          <p className="font-medium">{k + 1}. {qq.text} {r.correct ? "✓" : "✗"}</p>
          <p className="text-xs mt-1">Correct answer: {[].concat(r.answer).map((a) => qq.options[a]).join(", ")}</p>
          {r.explanation && <p className="text-xs text-grey mt-1">{r.explanation}</p>}
        </div>); })}</div>
      <Button variant="secondary" className="mt-4" onClick={() => { setResult(null); setAns({}); setReview({}); setI(0); setLeft(q.durationSec || 300); setStarted(false); }} data-testid="quiz-retake">Retake</Button>
    </div>
  );
  if (!started) return (
    <div className="bg-white text-black rounded-xl p-6" data-testid="quiz-intro">
      <Badge tone="brand">{res.type === "QUIZ" ? "Chapter quiz" : "Practice test"}</Badge>
      <p className="font-heading text-xl font-bold mt-2">{res.title}</p>
      <p className="text-sm text-grey mt-2">{q.instructions || "Answer all questions."}</p>
      <p className="text-sm mt-2">{q.questions.length} questions · {Math.round((q.durationSec || 300) / 60)} minutes{q.passMark ? ` · pass mark ${q.passMark}` : ""}</p>
      <Button variant="brand" className="mt-4" onClick={() => setStarted(true)} data-testid="quiz-start">Start quiz</Button>
    </div>
  );
  const cur = q.questions[i];
  const pick = (v) => setAns({ ...ans, [cur.id]: cur.type === "MULTI" ? ((ans[cur.id] || []).includes(v) ? ans[cur.id].filter((x) => x !== v) : [...(ans[cur.id] || []), v]) : v });
  const chosen = (v) => (cur.type === "MULTI" ? (ans[cur.id] || []).includes(v) : ans[cur.id] === v);
  return (
    <div className="bg-white text-black rounded-xl p-6" data-testid="quiz-running">
      <div className="flex justify-between items-center mb-4"><span className="text-sm text-grey">Question {i + 1} of {q.questions.length}{cur.type === "MULTI" && " · select all that apply"}</span><span className={cx("flex items-center gap-1 text-sm font-semibold", left < 30 && "text-red-600")} data-testid="quiz-timer"><Timer className="w-4 h-4" />{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span></div>
      <p className="font-semibold">{cur.text}</p>
      <div className="mt-4 space-y-2">{cur.options.map((o, k) => (
        <button key={k} onClick={() => pick(String(k))} data-testid={`quiz-option-${k}`} className={cx("w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors", chosen(String(k)) ? "border-brand bg-brand-light" : "border-gray-200 hover:bg-gray-50")}>{o}</button>
      ))}</div>
      <div className="flex flex-wrap gap-1.5 mt-5" data-testid="quiz-palette">{q.questions.map((qq, k) => (
        <button key={qq.id} onClick={() => setI(k)} className={cx("w-8 h-8 rounded-md text-xs font-medium border", k === i && "ring-2 ring-brand", review[qq.id] ? "bg-amber-100 border-amber-300" : ans[qq.id] !== undefined ? "bg-emerald-100 border-emerald-300" : "bg-white border-gray-200")}>{k + 1}</button>
      ))}</div>
      <div className="flex justify-between mt-5 gap-2 flex-wrap">
        <div className="flex gap-2"><Button variant="secondary" size="sm" disabled={i === 0} onClick={() => setI(i - 1)} data-testid="quiz-prev">Previous</Button><Button variant="secondary" size="sm" disabled={i === q.questions.length - 1} onClick={() => setI(i + 1)} data-testid="quiz-next">Next</Button></div>
        <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setReview({ ...review, [cur.id]: !review[cur.id] })} data-testid="quiz-mark-review"><Flag className="w-3.5 h-3.5" />{review[cur.id] ? "Unmark" : "Mark for review"}</Button><Button variant="brand" size="sm" onClick={() => setConfirm(true)} data-testid="quiz-submit">Submit</Button></div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Submit quiz?" testid="quiz-confirm" footer={<><Button variant="secondary" onClick={() => setConfirm(false)}>Keep answering</Button><Button variant="brand" onClick={() => submit(false)} data-testid="quiz-confirm-submit">Submit</Button></>}>
        <p className="text-sm">You answered {Object.keys(ans).length} of {q.questions.length} questions.</p>
      </Modal>
    </div>
  );
}

