/**
 * Dịch vụ giao tiếp với Google Gemini LLM API cho ứng dụng LinguLearn
 * Sử dụng fetch gọi REST API của mô hình gemini-3.5-flash-lite
 */

const GEMINI_MODEL = "gemini-3.5-flash-lite";

const getGeminiHttpErrorMessage = (status, providerMessage = "") => {
  const message = String(providerMessage || "").replace(/\s+/g, " ").trim();
  const normalizedMessage = message.toLowerCase();
  const detail = message ? ` Chi tiết: ${message.slice(0, 240)}` : "";

  if (
    normalizedMessage.includes("api_key_invalid") ||
    normalizedMessage.includes("api key not valid") ||
    normalizedMessage.includes("invalid api key")
  ) {
    return "Google từ chối API key. Hãy tạo lại khóa trong Google AI Studio và thay giá trị EXPO_PUBLIC_GEMINI_API_KEY." + detail;
  }
  if (
    normalizedMessage.includes("has not been used") ||
    normalizedMessage.includes("not been enabled") ||
    normalizedMessage.includes("generativelanguage.googleapis.com has not")
  ) {
    return "Gemini API chưa được bật cho Google Cloud project gắn với khóa này. Bật Generative Language API rồi thử lại." + detail;
  }
  if (
    normalizedMessage.includes("api_key_service_blocked") ||
    normalizedMessage.includes("api key not authorized") ||
    normalizedMessage.includes("referer") ||
    normalizedMessage.includes("api restrictions")
  ) {
    return "Khóa bị giới hạn quyền truy cập Gemini API. Kiểm tra API restrictions và ứng dụng được phép dùng khóa trong Google Cloud." + detail;
  }
  if (status === 401 || status === 403) {
    return "Google từ chối xác thực API key. Kiểm tra khóa, project, quyền truy cập và giới hạn API." + detail;
  }
  if (status === 429) {
    return "Gemini đã chạm hạn mức hoặc giới hạn tốc độ của project gắn với API key. Khóa mới có thể vẫn dùng cùng project/quota." + detail;
  }
  if (
    status === 503 ||
    normalizedMessage.includes("high demand") ||
    normalizedMessage.includes("overloaded")
  ) {
    return "Gemini đang quá tải (high demand). Vui lòng thử lại sau." + detail;
  }
  if (status === 404) {
    return `Không tìm thấy model Gemini ${GEMINI_MODEL}. Kiểm tra model có được hỗ trợ cho project/API key này không.` + detail;
  }
  if (status === 400) {
    return "Gemini từ chối định dạng yêu cầu. Kiểm tra cấu hình model hoặc tham số JSON." + detail;
  }
  if (status >= 500) {
    return "Dịch vụ Gemini đang gặp sự cố. Vui lòng thử lại sau." + detail;
  }
  return `Gemini không thể xử lý yêu cầu (HTTP ${status}).${detail}`;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableGeminiError = (status, message = "", error = null) => {
  if (error?.name === "AbortError") return true;
  if (status === 429 || status === 503 || status === 502 || status === 504) {
    return true;
  }
  const text = String(message || error?.message || "").toLowerCase();
  return (
    text.includes("high demand") ||
    text.includes("overloaded") ||
    text.includes("unavailable") ||
    text.includes("resource_exhausted") ||
    text.includes("rate limit") ||
    text.includes("timeout") ||
    text.includes("timed out")
  );
};

const requestGeminiJson = async (prompt, contents, temperature = 0.7) => {
  const apiKey = (process.env.EXPO_PUBLIC_GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error(
      "Chưa cấu hình Gemini API key. Hãy thêm EXPO_PUBLIC_GEMINI_API_KEY vào file .env rồi khởi động lại Expo."
    );
  }

  const maxRetries = 2;
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: prompt }] },
            contents,
            generationConfig: {
              responseMimeType: "application/json",
              temperature,
            },
          }),
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        let providerMessage = "";
        try {
          providerMessage = JSON.parse(errorText)?.error?.message || "";
        } catch {
          providerMessage = "";
        }
        const httpError = new Error(
          getGeminiHttpErrorMessage(response.status, providerMessage)
        );
        if (
          attempt < maxRetries &&
          isRetryableGeminiError(response.status, providerMessage)
        ) {
          lastError = httpError;
          await sleep(1000 * Math.pow(2, attempt));
          continue;
        }
        throw httpError;
      }

      let data;
      try {
        data = await response.json();
      } catch (error) {
        console.warn("Không thể đọc JSON phản hồi Gemini:", error);
        throw new Error("Gemini trả về dữ liệu không đọc được. Vui lòng thử lại.");
      }
      const parts = data.candidates?.[0]?.content?.parts || [];
      const textParts = parts.filter(
        (part) => typeof part.text === "string" && !part.thought
      );
      const rawText = (textParts.length ? textParts : parts)
        .filter((part) => typeof part.text === "string")
        .map((part) => part.text)
        .join("")
        .trim();
      if (!rawText) {
        throw new Error("Gemini không trả về nội dung. Vui lòng thử lại.");
      }

      try {
        const cleanedText = rawText
          .replace(/```json/gi, "")
          .replace(/```/g, "")
          .trim();
        try {
          return JSON.parse(cleanedText);
        } catch (parseError) {
          const firstBrace = cleanedText.indexOf("{");
          const lastBrace = cleanedText.lastIndexOf("}");
          if (firstBrace < 0 || lastBrace <= firstBrace) throw parseError;
          return JSON.parse(cleanedText.slice(firstBrace, lastBrace + 1));
        }
      } catch (error) {
        console.warn("Gemini trả về JSON không hợp lệ:", error);
        throw new Error("Phản hồi AI không đúng định dạng. Vui lòng thử lại.");
      }
    } catch (error) {
      if (error.name === "AbortError") {
        const timeoutError = new Error(
          "AI mất quá nhiều thời gian phản hồi. Vui lòng thử lại."
        );
        if (attempt < maxRetries) {
          lastError = timeoutError;
          await sleep(1000 * Math.pow(2, attempt));
          continue;
        }
        throw timeoutError;
      }
      if (
        error.message?.includes("Network request failed") ||
        error instanceof TypeError
      ) {
        throw new Error("Không có kết nối mạng. Kiểm tra internet rồi thử lại.");
      }
      if (
        attempt < maxRetries &&
        isRetryableGeminiError(null, error?.message, error)
      ) {
        lastError = error;
        await sleep(1000 * Math.pow(2, attempt));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError || new Error("Dịch vụ Gemini đang bận. Vui lòng thử lại sau.");
};

const toGeminiContents = (messages) => {
  const contents = [];
  messages.forEach((message) => {
    const role =
      message.role === "model" || message.role === "assistant" ? "model" : "user";
    const text = message.text || message.content || "";
    if (!text.trim()) return;

    const previous = contents[contents.length - 1];
    if (previous?.role === role) {
      previous.parts[0].text += `\n${text}`;
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  });
  return contents;
};

const cefrGuidance = (level) => {
  const guidance = {
    A1: "Prefer very common words, short one-clause sentences, and familiar situations.",
    A2: "Prefer everyday vocabulary, short sentences, and familiar practical contexts.",
    B1: "Use natural everyday language, moderate sentence length, and relevant context.",
    B2: "Use varied language, richer context, and idiomatic expressions when appropriate.",
    C1: "Use precise, nuanced language and natural register, including subtle distinctions where relevant.",
  };
  return guidance[level] || guidance.B1;
};

const formatWeaknessContext = (profile) => {
  const counts = profile?.counts || {};
  return Object.entries(counts)
    .filter(([, count]) => Number(count) > 0)
    .sort((first, second) => Number(second[1]) - Number(first[1]))
    .slice(0, 3)
    .map(([type, count]) => `${type.replace(/_/g, " ")} (${count} lần)`)
    .join(", ");
};

export const sendMessageToChatAI = async (
  userMessage,
  chatHistory = [],
  cefrLevel = "B1",
  weaknessProfile = null
) => {
  const weaknessContext = formatWeaknessContext(weaknessProfile);
  const prompt = `
Bạn là Chat AI trong ứng dụng LinguLearn, một trợ lý hỏi đáp thân thiện, chính xác và linh hoạt.
- Cấp độ CEFR của người học là ${cefrLevel}. ${cefrGuidance(cefrLevel)}
- Trả lời cùng ngôn ngữ người dùng đang sử dụng trong câu hỏi mới nhất: tiếng Việt thì trả lời tiếng Việt; tiếng Anh thì trả lời tiếng Anh.
- Với câu hỏi về ngữ pháp/từ vựng tiếng Anh, giải thích rõ ràng bằng tiếng Việt khi người dùng hỏi tiếng Việt; nếu họ hỏi bằng tiếng Anh, trả lời tiếng Anh và chỉ thêm giải thích tiếng Việt khi hữu ích.
- Với trò chuyện tự do, trả lời tự nhiên và bám sát ngữ cảnh. Không ép cuộc trò chuyện thành bài luyện tiếng Anh.
${weaknessContext ? `- Khi có liên quan, ưu tiên ví dụ ngắn giúp người học luyện các điểm yếu: ${weaknessContext}. Không gượng ép vào câu trả lời không liên quan.` : ""}
- Không bịa thông tin. Nếu câu hỏi thiếu dữ kiện, hãy hỏi lại ngắn gọn.
Trả về JSON hợp lệ với các trường:
{"reply":"câu trả lời","correctedGrammar":"","explanation":""}
Chỉ điền correctedGrammar và explanation khi người dùng viết tiếng Anh có lỗi đáng chú ý; phần giải thích lỗi dùng tiếng Việt. Nếu không có lỗi hoặc không liên quan, để chuỗi rỗng.
`.trim();

  const contents = toGeminiContents([
    ...chatHistory,
    { role: "user", text: userMessage },
  ]);
  const result = await requestGeminiJson(prompt, contents);
  if (typeof result.reply !== "string" || !result.reply.trim()) {
    throw new Error("Chat AI chưa tạo được câu trả lời. Vui lòng thử lại.");
  }
  return {
    reply: result.reply,
    correctedGrammar:
      typeof result.correctedGrammar === "string" ? result.correctedGrammar : "",
    explanation: typeof result.explanation === "string" ? result.explanation : "",
  };
};

export const generalChat = (
  userMessage,
  chatHistory = [],
  cefrLevel = "B1",
  weaknessProfile = null
) =>
  sendMessageToChatAI(
    userMessage,
    chatHistory,
    cefrLevel,
    weaknessProfile
  );

export const startTutorConversation = async (topic, cefrLevel = "B1") => {
  const prompt = `
Bạn là Gia sư AI tiếng Anh của LinguLearn. Bắt đầu một buổi hội thoại về chủ đề "${topic}".
Điều chỉnh từ vựng và độ dài câu theo CEFR ${cefrLevel}: ${cefrGuidance(cefrLevel)}
Chỉ trả lời bằng tiếng Anh. Viết lời mở đầu ngắn gọn, tự nhiên và đặt một câu hỏi mở để người học bắt đầu nói.
Không giải thích ngữ pháp hoặc giảng lý thuyết.
Trả về JSON: {"reply":"lời mở đầu bằng tiếng Anh"}
`.trim();
  const result = await requestGeminiJson(prompt, [
    { role: "user", parts: [{ text: `Let's talk about ${topic}.` }] },
  ]);
  if (typeof result.reply !== "string" || !result.reply.trim()) {
    throw new Error("Gia sư AI chưa tạo được lời mở đầu.");
  }
  return result.reply;
};

export const sendTutorMessage = async (
 topic,
 chatHistory,
 userMessage,
 cefrLevel = "B1",
 weaknessProfile = null
) => {
 const weaknessContext = formatWeaknessContext(weaknessProfile);
  const prompt = `
Bạn là Gia sư AI đang luyện hội thoại tiếng Anh với học viên về chủ đề "${topic}".
Cấp độ CEFR của học viên: ${cefrLevel}. ${cefrGuidance(cefrLevel)}
Luôn phản hồi bằng tiếng Anh, bám sát chủ đề và giữ cuộc trò chuyện tự nhiên.
${weaknessContext ? `Nếu tự nhiên trong mạch hội thoại, chọn từ/cấu trúc giúp học viên củng cố: ${weaknessContext}.` : ""}
Đừng ngắt mạch để giảng lý thuyết dài. Nếu học viên mắc lỗi, hãy dùng cách diễn đạt đúng trong câu trả lời một cách tự nhiên; để dành phân tích chi tiết đến cuối buổi.
Trả về JSON: {"reply":"câu trả lời bằng tiếng Anh"}
`.trim();
  const contents = toGeminiContents([
  { role: "user", text: `We are practicing English about "${topic}".` },
    ...chatHistory,
    { role: "user", text: userMessage },
  ]);
  const result = await requestGeminiJson(prompt, contents);
  if (typeof result.reply !== "string" || !result.reply.trim()) {
    throw new Error("Gia sư AI chưa tạo được phản hồi. Vui lòng thử lại.");
  }
  return result.reply;
};

export const tutorReply = (
  topic,
  chatHistory,
  userMessage,
  cefrLevel = "B1",
  weaknessProfile = null
) =>
  sendTutorMessage(
    topic,
    chatHistory,
    userMessage,
    cefrLevel,
    weaknessProfile
  );

export const suggestTutorReplies = async (
  topic,
  chatHistory = [],
  cefrLevel = "B1"
) => {
  const prompt = `
Bạn là Gia sư AI LinguLearn. Gợi ý 2 hoặc 3 câu trả lời tiếp theo mà người học có thể gửi
trong hội thoại về "${topic}", phù hợp cấp độ CEFR ${cefrLevel}: ${cefrGuidance(cefrLevel)}
Chỉ viết câu tiếng Anh tự nhiên, ngắn gọn; kèm bản dịch tiếng Việt ngắn.
Các gợi ý phải hợp ngữ cảnh cuối hội thoại, không phải câu trả lời thay cho gia sư.
Trả duy nhất JSON:
{"suggestions":[{"text":"English response","translation":"Nghĩa tiếng Việt"}]}
`.trim();
  const result = await requestGeminiJson(
    prompt,
    toGeminiContents(
      chatHistory.length
        ? [
            { role: "user", text: `We are practicing English about "${topic}".` },
            ...chatHistory,
          ]
        : [{ role: "user", text: `Let's talk about ${topic}.` }]
    ),
    0.6
  );
  if (!Array.isArray(result.suggestions)) {
    throw new Error("AI chưa tạo được gợi ý câu trả lời. Vui lòng thử lại.");
  }
  const suggestions = result.suggestions
    .filter(
      (item) =>
        item &&
        typeof item.text === "string" &&
        item.text.trim() &&
        typeof item.translation === "string"
    )
    .slice(0, 3)
    .map((item) => ({
      text: item.text.trim(),
      translation: item.translation.trim(),
    }));
  if (suggestions.length < 2) {
    throw new Error("AI chưa tạo đủ gợi ý câu trả lời. Vui lòng thử lại.");
  }
  return suggestions;
};

export const analyzeTutorConversation = async (
  topic,
  userMessages,
  cefrLevel = "B1"
) => {
  if (!Array.isArray(userMessages) || !userMessages.length) {
    throw new Error("Phiên này chưa có câu trả lời để phân tích.");
  }

  const prompt = `
Bạn là giám khảo tiếng Anh tận tâm. Phân tích toàn bộ câu người học đã nói trong buổi luyện hội thoại về chủ đề "${topic}".
Đánh giá theo chuẩn CEFR ${cefrLevel}; không xem cấu trúc vượt quá trình độ như lỗi nếu người học dùng đúng. Điều chỉnh kỳ vọng từ vựng, độ phức tạp và độ tự nhiên theo cấp độ này.
Đưa ra điểm tổng quan từ 0 đến 10, nhận xét cân bằng; nêu điểm mạnh dựa trên bằng chứng; sửa những lỗi đáng chú ý; gợi ý câu mẫu sát chủ đề và phù hợp để tiến thêm một bước từ ${cefrLevel}.
Giải thích lỗi ngắn gọn bằng tiếng Việt. Loại lỗi dùng một trong các mã: article_preposition, subject_verb_agreement, verb_tense, word_form_order, vocabulary, other.
Không bịa lỗi. Nếu không có lỗi, trả mistakes là mảng rỗng.
Trả về JSON đúng cấu trúc:
{
  "overallScore": 0,
  "overallComment": "nhận xét bằng tiếng Việt",
  "strengths": [{"text":"điểm làm tốt bằng tiếng Việt","example":"trích câu/cách diễn đạt của người học"}],
  "mistakes": [{"original":"câu gốc","correction":"câu sửa tự nhiên","type":"vocabulary","explanation":"giải thích tiếng Việt"}],
  "suggestedPhrases": ["câu tiếng Anh liên quan chủ đề"]
}
`.trim();
  const transcript = userMessages
    .map((text, index) => `${index + 1}. ${text}`)
    .join("\n");
  const result = await requestGeminiJson(
    prompt,
    [{ role: "user", parts: [{ text: transcript }] }],
    0.3
  );

  const overallScore = Number(result.overallScore);
  if (!Number.isFinite(overallScore)) {
    throw new Error("Bản phân tích từ AI không có điểm hợp lệ.");
  }

  const strengths = Array.isArray(result.strengths)
    ? result.strengths
        .filter((item) => typeof item === "string" || (item && typeof item === "object"))
        .map((item) =>
          typeof item === "string"
            ? { text: item, example: "" }
            : {
                text: typeof item.text === "string" ? item.text : "",
                example: typeof item.example === "string" ? item.example : "",
              }
        )
    : [];
  const mistakes = Array.isArray(result.mistakes)
    ? result.mistakes
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          original: typeof item.original === "string" ? item.original : "",
          correction: typeof item.correction === "string" ? item.correction : "",
          type: typeof item.type === "string" ? item.type : "other",
          explanation:
            typeof item.explanation === "string" ? item.explanation : "",
        }))
    : [];

  return {
    overallScore: Math.max(0, Math.min(10, overallScore)),
    overallComment:
      typeof result.overallComment === "string" ? result.overallComment : "",
    strengths,
    mistakes,
    suggestedPhrases: Array.isArray(result.suggestedPhrases)
      ? result.suggestedPhrases.filter((phrase) => typeof phrase === "string")
      : [],
  };
};

export const evaluateTutorSession = (
  topic,
  userMessages,
  cefrLevel = "B1"
) => analyzeTutorConversation(topic, userMessages, cefrLevel);

export const evaluateSpeakingPractice = async (transcript, cefrLevel = "B1") => {
  const text = String(transcript || "").trim();
  if (!text) throw new Error("Hãy nhập câu vừa luyện nói để nhận phản hồi.");

  const prompt = `
Bạn là trợ lý luyện nói tiếng Anh LinguLearn. Đánh giá câu tiếng Anh người học vừa luyện theo CEFR ${cefrLevel}.
Nhận xét ngắn về độ tự nhiên, đưa câu sửa nếu cần và một gợi ý phát âm/trọng âm hữu ích dựa trên văn bản.
Không khẳng định đã nghe âm thanh; chỉ đánh giá nội dung văn bản và gợi ý cách đọc.
Trả JSON: {"naturalnessScore":8,"feedback":"...","correctedSentence":"...","pronunciationTip":"..."}
`.trim();
  const result = await requestGeminiJson(
    prompt,
    [{ role: "user", parts: [{ text }] }],
    0.2
  );
  const score = Number(result.naturalnessScore);
  if (!Number.isFinite(score)) {
    throw new Error("AI chưa chấm được độ tự nhiên. Vui lòng thử lại.");
  }
  return {
    naturalnessScore: Math.max(0, Math.min(10, score)),
    feedback: typeof result.feedback === "string" ? result.feedback : "",
    correctedSentence:
      typeof result.correctedSentence === "string"
        ? result.correctedSentence
        : text,
    pronunciationTip:
      typeof result.pronunciationTip === "string"
        ? result.pronunciationTip
        : "",
  };
};

export const respondToTutorAudio = async ({
  audioBase64,
  mimeType,
  topic,
  history = [],
  cefrLevel = "B1",
  weaknessProfile = null,
}) => {
  const supportedMimeTypes = ["audio/mp4", "audio/webm", "audio/aac", "audio/wav"];
  if (
    typeof audioBase64 !== "string" ||
    !audioBase64.trim() ||
    !supportedMimeTypes.includes(mimeType)
  ) {
    throw new Error("Bản ghi âm không hợp lệ. Hãy ghi âm lại rồi thử gửi.");
  }

  const weaknessContext = formatWeaknessContext(weaknessProfile);
  const prompt = `
Bạn là Gia sư AI LinguLearn, đang trò chuyện bằng tiếng Anh về "${topic || "giao tiếp hằng ngày"}".
Trình độ người học là CEFR ${cefrLevel}: ${cefrGuidance(cefrLevel)}
${weaknessContext ? `Khi phù hợp, chú ý củng cố các điểm yếu: ${weaknessContext}` : ""}
Nghe audio cuối cùng của người học và:
1. Chép chính xác câu tiếng Anh người học nói vào transcript.
2. Trả lời ngắn gọn bằng tiếng Anh, tự nhiên, tiếp nối hội thoại và đặt một câu hỏi ngắn để duy trì trò chuyện.
3. Nếu có lỗi, đưa câu sửa ngắn vào correctedGrammar và giải thích ngắn bằng tiếng Việt; nếu câu ổn, để cả hai trường rỗng.
Không tự bịa transcript nếu không nghe rõ. Trả JSON: {"transcript":"...","reply":"...","correctedGrammar":"","explanation":""}
`.trim();
  const contents = toGeminiContents([
    ...(topic
      ? [{ role: "user", text: `We are practicing English about "${topic}".` }]
      : []),
    ...history,
  ]);
  const audioParts = [
    { text: "Transcribe and respond to this short English voice message." },
    { inlineData: { mimeType, data: audioBase64 } },
  ];
  const lastContent = contents[contents.length - 1];
  if (lastContent?.role === "user") {
    lastContent.parts.push(...audioParts);
  } else {
    contents.push({ role: "user", parts: audioParts });
  }

  const result = await requestGeminiJson(prompt, contents, 0.4);
  const transcript =
    typeof result.transcript === "string" ? result.transcript.trim() : "";
  const reply = typeof result.reply === "string" ? result.reply.trim() : "";
  if (!transcript) {
    throw new Error("Gia sư chưa nghe rõ câu nói. Hãy ghi âm lại gần micro hơn.");
  }
  if (!reply) {
    throw new Error("Gia sư AI chưa tạo được phản hồi. Vui lòng thử lại.");
  }

  return {
    transcript,
    reply,
    correctedGrammar:
      typeof result.correctedGrammar === "string"
        ? result.correctedGrammar.trim()
        : "",
    explanation:
      typeof result.explanation === "string" ? result.explanation.trim() : "",
  };
};

export const generateDailyChallenge = async (
  cefrLevel = "B1",
  weakTopics = []
) => {
  const weaknessContext = Array.isArray(weakTopics)
    ? weakTopics
        .slice(0, 3)
        .map((item) => `${item.type || item} (${item.count || 0})`)
        .join(", ")
    : "";
  const prompt = `
Tạo đúng 3 câu trắc nghiệm tiếng Anh ngắn cho thử thách học 3 phút.
CEFR ${cefrLevel}: ${cefrGuidance(cefrLevel)}
${weaknessContext ? `Ưu tiên các điểm yếu: ${weaknessContext}.` : ""}
Mỗi câu có prompt, đúng 4 options là chuỗi, correctAnswer trùng một lựa chọn, explanation ngắn bằng tiếng Việt.
Trả JSON: {"questions":[{"prompt":"...","options":["...","...","...","..."],"correctAnswer":"...","explanation":"..."}]}
`.trim();
  const result = await requestGeminiJson(
    prompt,
    [{ role: "user", parts: [{ text: "Tạo thử thách hôm nay." }] }],
    0.3
  );
  const questions = Array.isArray(result.questions) ? result.questions : [];
  if (questions.length !== 3) {
    throw new Error("AI chưa tạo đủ 3 câu thử thách. Vui lòng thử lại.");
  }
  return questions.map((question, index) => {
    const options = Array.isArray(question.options)
      ? question.options.filter((option) => typeof option === "string")
      : [];
    const promptText = String(question.prompt || "").trim();
    const correctAnswer = String(question.correctAnswer || "").trim();
    if (
      !promptText ||
      options.length !== 4 ||
      !options.includes(correctAnswer)
    ) {
      throw new Error(`Câu thử thách ${index + 1} chưa đúng định dạng.`);
    }
    return {
      id: `daily-${index + 1}`,
      prompt: promptText,
      options,
      correctAnswer,
      explanation:
        typeof question.explanation === "string" ? question.explanation : "",
    };
  });
};

export const generateWeeklyProgressReport = async ({
  weeklyXp = 0,
  streak = 0,
  cefrLevel = "A1",
  weakTopics = [],
}) => {
  const prompt = `
Bạn là cố vấn học tập LinguLearn. Viết báo cáo tuần ngắn gọn, tích cực nhưng thực tế dựa trên dữ liệu:
XP tuần: ${Number(weeklyXp) || 0}; chuỗi học hiện tại: ${Number(streak) || 0} ngày; CEFR: ${cefrLevel};
điểm yếu: ${JSON.stringify(Array.isArray(weakTopics) ? weakTopics.slice(0, 5) : [])}.
Không tự suy diễn dữ liệu chưa có. Trả JSON: {"summary":"...","strengths":["..."],"focusSuggestions":["..."],"nextWeekGoal":"..."}.
`.trim();
  const result = await requestGeminiJson(
    prompt,
    [{ role: "user", parts: [{ text: "Tạo báo cáo tiến độ tuần." }] }],
    0.3
  );
  if (typeof result.summary !== "string" || !result.summary.trim()) {
    throw new Error("AI chưa tạo được báo cáo tuần. Vui lòng thử lại.");
  }
  return {
    summary: result.summary.trim(),
    strengths: Array.isArray(result.strengths)
      ? result.strengths.filter((item) => typeof item === "string").slice(0, 3)
      : [],
    focusSuggestions: Array.isArray(result.focusSuggestions)
      ? result.focusSuggestions
          .filter((item) => typeof item === "string")
          .slice(0, 3)
      : [],
    nextWeekGoal:
      typeof result.nextWeekGoal === "string" ? result.nextWeekGoal : "",
  };
};

export const gradeTranslations = async (
  input,
  cefrLevel = "B1"
) => {
  const isSingle = !Array.isArray(input);
  const translations = isSingle ? [input] : input;
  if (!translations.length) return [];
  if (
    translations.some(
      (translation) =>
        !translation ||
        typeof translation !== "object" ||
        (typeof translation.id !== "string" &&
          typeof translation.id !== "number") ||
        typeof translation.prompt !== "string" ||
        typeof translation.answer !== "string"
    )
  ) {
    throw new Error(
      "Dữ liệu câu dịch chưa đầy đủ. Hãy kiểm tra câu hỏi và câu trả lời."
    );
  }

  const prompt = `
Bạn là giám khảo tiếng Việt cho bài kiểm tra dịch Anh → Việt.
Đề bài được tạo ở cấp độ CEFR ${cefrLevel}; dùng đúng độ khó này khi xét nghĩa và kỳ vọng về ý nghĩa của câu.
Đánh giá từng câu trả lời theo độ chính xác ngữ nghĩa, không yêu cầu dịch sát từng từ.
Chấp nhận cách diễn đạt tự nhiên khác nhau nếu giữ đúng ý chính; trừ điểm khi bỏ sót hoặc làm sai nghĩa quan trọng.
Điểm là số từ 0 đến 1. isCorrect phải true khi score >= 0.7, ngược lại false.
Viết feedback ngắn gọn bằng tiếng Việt và referenceAnswer là bản dịch tham khảo tự nhiên.
Đánh giá riêng từng mục, giữ nguyên id.
Trả duy nhất JSON theo cấu trúc:
{"results":[{"id":"...","isCorrect":true,"score":0.9,"feedback":"...","referenceAnswer":"..."}]}
`.trim();

  const result = await requestGeminiJson(
    prompt,
    [
      {
        role: "user",
        parts: [{ text: JSON.stringify(translations) }],
      },
    ],
    0.2
  );
  const rawResults = Array.isArray(result.results) ? result.results : [];
  const resultsById = new Map(
    rawResults
      .filter(
        (item) =>
          item &&
          (typeof item.id === "string" || typeof item.id === "number")
      )
      .map((item) => [String(item.id), item])
  );

  const results = translations.map((translation) => {
    const graded = resultsById.get(String(translation.id));
    const score = Number(graded?.score);
    if (
      !graded ||
      typeof graded.isCorrect !== "boolean" ||
      !Number.isFinite(score) ||
      typeof graded.feedback !== "string"
    ) {
      throw new Error(
        "Gemini chưa chấm đủ các câu dịch. Vui lòng thử nộp bài lại."
      );
    }

    const normalizedScore = Math.max(0, Math.min(1, score));
    return {
      id: String(translation.id),
      isCorrect: normalizedScore >= 0.7,
      score: normalizedScore,
      feedback: graded.feedback.trim(),
      referenceAnswer:
        typeof graded.referenceAnswer === "string" &&
        graded.referenceAnswer.trim()
          ? graded.referenceAnswer.trim()
          : translation.referenceAnswer || "",
    };
  });
  return isSingle ? results[0] : results;
};

export const gradeQuizTranslations = (translations, cefrLevel = "B1") =>
  gradeTranslations(translations, cefrLevel);

export const generateExercises = async ({
  targetLanguage = "English",
  cefrLevel = "B1",
  topic = "Grammar & Vocabulary",
  mistakesContext = [],
  numQuestions = 5,
  questionMode = "mixed",
  validationFeedback = "",
}) => {
  const allowedModes = [
    "mixed",
    "multiple_choice",
    "fill_in_blank",
    "translation_en_vi",
    "weakness_review",
  ];
  if (!Number.isInteger(numQuestions) || numQuestions < 1 || numQuestions > 10) {
    throw new Error("Số lượng câu hỏi phải từ 1 đến 10.");
  }
  if (!allowedModes.includes(questionMode)) {
    throw new Error("Dạng bài kiểm tra không hợp lệ.");
  }

  const weaknessContext = Array.isArray(mistakesContext)
    ? mistakesContext
        .map((item) => {
          if (typeof item === "string") return item;
          if (!item || typeof item !== "object") return "";
          const label = `${item.type || "vocabulary"} (${item.count || 0} lần)`;
          const example = item.original
            ? `; ví dụ "${item.original}" → "${item.correction || ""}"`
            : "";
          return `${label}${example}`;
        })
        .filter(Boolean)
        .join("\n")
    : "";
  const modeInstruction =
    questionMode === "mixed" || questionMode === "weakness_review"
      ? "Trộn cả ba dạng câu hỏi trong cùng đề."
      : `Tất cả câu hỏi phải thuộc dạng "${questionMode}".`;
  const priorityInstruction =
    questionMode === "weakness_review"
      ? `Ưu tiên ôn các nhóm lỗi sau: ${weaknessContext || "điểm yếu đã ghi nhận"}.`
      : weaknessContext
        ? `Nếu phù hợp, tập trung củng cố các lỗi sau:\n${weaknessContext}`
        : "";
  const prompt = `
Bạn là chuyên gia khảo thí ngôn ngữ LinguLearn. Tạo chính xác ${numQuestions} câu hỏi tiếng ${targetLanguage}.
Trình độ CEFR: ${cefrLevel}. ${cefrGuidance(cefrLevel)}
Chủ đề: ${topic}.
${modeInstruction}
${priorityInstruction}

Quy tắc:
- multiple_choice: prompt tiếng Anh, đúng 4 options, correctAnswer trùng một lựa chọn.
- fill_in_blank: prompt bắt buộc chứa nguyên văn chuỗi ___ tại vị trí cần điền; không đưa đáp án vào prompt. Ví dụ: "She ___ to school every day." correctAnswer là "goes". hint ngắn, options là [].
- translation_en_vi: câu tiếng Anh hoàn chỉnh để dịch sang tiếng Việt; correctAnswer là bản dịch tham khảo; options là [].
- Mọi câu có id duy nhất, type, prompt, hint, options, correctAnswer, acceptedAnswers, mistakeType, explanation.
- mistakeType là một trong: subject_verb_agreement, verb_tense, article_preposition, word_form_order, vocabulary, other.
- acceptedAnswers chứa biến thể đúng cho câu điền từ; để [] cho câu dịch.
- explanation giải thích ngắn gọn bằng tiếng Việt.
${validationFeedback ? `Yêu cầu sửa từ lần kiểm định trước: ${validationFeedback}` : ""}
Trả duy nhất JSON theo mẫu:
{"questions":[{"id":"q1","type":"multiple_choice","prompt":"...","hint":"","options":["A","B","C","D"],"correctAnswer":"A","acceptedAnswers":[],"mistakeType":"vocabulary","explanation":"..."},{"id":"q2","type":"fill_in_blank","prompt":"She ___ to school every day.","hint":"Chia động từ go","options":[],"correctAnswer":"goes","acceptedAnswers":[],"mistakeType":"verb_tense","explanation":"Chủ ngữ số ít dùng goes."}]}
`.trim();
  const result = await requestGeminiJson(
    prompt,
    [{ role: "user", parts: [{ text: `Tạo đề ${numQuestions} câu.` }] }],
    0.4
  );
  const questions = Array.isArray(result)
    ? result
    : result && Array.isArray(result.questions)
      ? result.questions
      : null;
  if (!questions || questions.length !== numQuestions) {
    throw new Error(
      `AI không tạo đủ ${numQuestions} câu hỏi. Vui lòng thử tạo đề lại.`
    );
  }
  return questions;
};

/**
 * 1. Gửi tin nhắn trò chuyện với Gia sư AI (LinguTutor)
 * @param {string|object} userMessage - Tin nhắn từ người dùng (hoặc object config)
 * @param {string} targetLanguage - Ngôn ngữ đang học (mặc định: 'English')
 * @param {string} level - Trình độ CEFR của học viên (mặc định: 'B1')
 * @param {Array} chatHistory - Lịch sử hội thoại trước đó [{ role: 'user'|'model', text: '...' }]
 * @returns {Promise<{ reply: string, correctedGrammar: string, explanation: string }>}
 */
export const sendMessageToTutor = async (
  userMessage,
  targetLanguage = "English",
  level = "B1",
  chatHistory = []
) => {
  // Hỗ trợ cả 2 cách gọi: truyền từng tham số hoặc truyền 1 object config
  let actualMessage = userMessage;
  let actualLang = targetLanguage;
  let actualLevel = level;
  let actualHistory = chatHistory;
  let actualWeaknessProfile = null;

  if (typeof userMessage === "object" && userMessage !== null) {
    actualMessage = userMessage.userMessage || userMessage.text || "";
    actualLang = userMessage.targetLanguage || targetLanguage;
    actualLevel = userMessage.level || userMessage.userLevel || level;
    actualHistory = userMessage.chatHistory || userMessage.history || chatHistory;
    actualWeaknessProfile = userMessage.weaknessProfile || null;
  }

  // System Instruction định hình vai trò và ép buộc định dạng JSON
  const systemInstructionText = `
Bạn là "LinguTutor", một gia sư ngoại ngữ AI thân thiện, tận tâm và chuyên nghiệp trong ứng dụng LinguLearn.
- Ngôn ngữ học viên đang học: ${actualLang}.
- Trình độ hiện tại của học viên (CEFR): ${actualLevel}.
- Điều chỉnh độ khó theo cấp độ này: ${cefrGuidance(actualLevel)}
${formatWeaknessContext(actualWeaknessProfile) ? `- Khi phù hợp, tập trung ví dụ vào điểm yếu: ${formatWeaknessContext(actualWeaknessProfile)}.` : ""}

Nhiệm vụ của bạn:
1. Trả lời tự nhiên, giao tiếp duy trì hội thoại bằng ${actualLang} sao cho phù hợp với trình độ ${actualLevel}. Hãy đặt thêm 1 câu hỏi mở hoặc gợi ý tình huống để người học hào hứng tiếp tục cuộc trò chuyện.
2. Kiểm tra câu của học viên:
   - Nếu câu của học viên có lỗi sai ngữ pháp, dùng từ chưa chuẩn, hoặc diễn đạt chưa tự nhiên: Hãy viết lại câu đó chuẩn xác và tự nhiên hơn vào trường "correctedGrammar", đồng thời giải thích ngắn gọn, dễ hiểu bằng tiếng Việt vào trường "explanation".
   - Nếu câu của học viên đã đúng hoàn toàn về ngữ pháp và từ vựng: BẮT BUỘC trả về chuỗi rỗng "" cho "correctedGrammar" và chuỗi rỗng "" cho "explanation".

QUY TẮC BẮT BUỘC:
Trả về DUY NHẤT một chuỗi JSON hợp lệ (không kèm theo markdown \`\`\`json hoặc bất kỳ ký tự nào khác bên ngoài), tuân theo đúng cấu trúc 3 trường sau:
{
  "reply": "Câu trả lời của bạn tiếp nối câu chuyện bằng ${actualLang}",
  "correctedGrammar": "Câu đã được sửa lại cho đúng và tự nhiên hơn (hoặc chuỗi rỗng \"\" nếu câu gốc đã chuẩn)",
  "explanation": "Giải thích ngắn gọn lỗi ngữ pháp bằng tiếng Việt (hoặc chuỗi rỗng \"\" nếu câu gốc đã chuẩn)"
}
`.trim();

  // Chuẩn bị danh sách contents phù hợp định dạng Gemini REST API
  const formattedContents = [];

  // Nạp lịch sử hội thoại trước đó (nếu có)
  if (Array.isArray(actualHistory) && actualHistory.length > 0) {
    for (const msg of actualHistory) {
      const role =
        msg.role === "model" || msg.role === "assistant" ? "model" : "user";
      const text = msg.text || msg.content || "";
      if (text.trim()) {
        formattedContents.push({
          role,
          parts: [{ text }],
        });
      }
    }
  }

  // Thêm tin nhắn hiện tại của học viên
  formattedContents.push({
    role: "user",
    parts: [{ text: actualMessage }],
  });

  const parsedResult = await requestGeminiJson(
    systemInstructionText,
    formattedContents,
    0.7
  );
  if (typeof parsedResult.reply !== "string" || !parsedResult.reply.trim()) {
    throw new Error("Gia sư AI chưa tạo được phản hồi. Vui lòng thử lại.");
  }
  return {
    reply: typeof parsedResult.reply === "string" ? parsedResult.reply : "",
    correctedGrammar:
      typeof parsedResult.correctedGrammar === "string"
        ? parsedResult.correctedGrammar
        : "",
    explanation:
      typeof parsedResult.explanation === "string"
        ? parsedResult.explanation
        : "",
  };
};

/**
 * Alias tương thích ngược cho useTutorStore
 */
export const chatWithAITutor = async (params) => {
  const result = await sendMessageToTutor(params);
  return {
    tutorResponse: result.reply,
    hasGrammarMistake: Boolean(result.correctedGrammar),
    correction: result.correctedGrammar
      ? {
          original: params.userMessage || "",
          corrected: result.correctedGrammar,
          explanationVi: result.explanation,
        }
      : null,
  };
};

/**
 * 2. Phân tích ngữ pháp chuyên sâu (Dành cho công cụ kiểm tra câu đơn lẻ)
 */
export const analyzeAndCorrectGrammar = async (
  sentence,
  targetLanguage = "English",
  cefrLevel = "B1"
) => {
  const prompt = `
Phân tích ngữ pháp cho câu trong ${targetLanguage} theo tiêu chuẩn CEFR ${cefrLevel}.
Trả về duy nhất JSON:
{
  "isCorrect": true/false,
  "originalSentence": "câu gốc",
  "correctedSentence": "câu đã được sửa đúng",
  "explanation": "giải thích chi tiết bằng tiếng Việt",
  "betterAlternatives": ["cách diễn đạt tự nhiên hơn 1", "cách diễn đạt tự nhiên hơn 2"]
}
`;
  const result = await requestGeminiJson(
    prompt,
    [{ role: "user", parts: [{ text: sentence }] }],
    0.2
  );
  if (
    typeof result.isCorrect !== "boolean" ||
    typeof result.correctedSentence !== "string"
  ) {
    throw new Error("AI trả về kết quả phân tích câu không hợp lệ.");
  }
  return {
    isCorrect: result.isCorrect,
    originalSentence:
      typeof result.originalSentence === "string"
        ? result.originalSentence
        : sentence,
    correctedSentence: result.correctedSentence,
    explanation:
      typeof result.explanation === "string" ? result.explanation : "",
    betterAlternatives: Array.isArray(result.betterAlternatives)
      ? result.betterAlternatives.filter(
          (alternative) => typeof alternative === "string"
        )
      : [],
  };
};

/**
 * 3. Sinh bài tập trắc nghiệm thích ứng
 */
export const generateAdaptiveQuiz = async ({
  topic = "Daily Conversation",
  level = "B1",
  numberOfQuestions = 5,
}) => {
  const questions = await generateExercises({
    topic,
    cefrLevel: level,
    numQuestions: numberOfQuestions,
    questionMode: "multiple_choice",
  });
  return {
    topic,
    level,
    questions: questions.map((question) => ({
      id: question.id,
      question: question.prompt,
      options: question.options,
      correctAnswerIndex: question.options.findIndex(
        (option) => option === question.correctAnswer
      ),
      explanation: question.explanation,
    })),
  };
};
