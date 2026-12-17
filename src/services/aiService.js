import { respondToTutorAudio } from "./llmService";

export const getTutorAudioResponse = async (options) => {
  const result = await respondToTutorAudio(options);
  const correction = result.correctedGrammar?.trim() || "";
  const explanation = result.explanation?.trim() || "";

  return {
    transcript: result.transcript,
    text: [
      result.reply,
      correction ? `Gợi ý sửa: ${correction}` : "",
      correction && explanation ? `Giải thích: ${explanation}` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    speechText: [
      result.reply,
      correction ? `A more natural way to say that is: ${correction}` : "",
    ]
      .filter(Boolean)
      .join(". "),
  };
};

export {
  evaluateSpeakingPractice,
  generateDailyChallenge,
  generateWeeklyProgressReport,
} from "./llmService";
