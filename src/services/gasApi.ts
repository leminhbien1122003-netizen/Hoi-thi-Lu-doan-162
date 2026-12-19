/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Question, Candidate, AnswerRecord, SubmissionResult, LeaderboardEntry, WeekId } from '../types';
import { MOCK_QUESTIONS, MOCK_LEADERBOARD, WEEKS_DATA } from '../data/mockData';
import {
  CustomQuestionRecord,
  AdminResultRow,
  NewQuestionInput,
  ContestMonthConfig,
  MonthlyQuestionBank,
  DEFAULT_CONTEST_MONTH,
  getCurrentContestMonth,
  buildAdminResultsList,
  canAddMoreChoiceQuestions,
  cloneMonthlyBankForNewMonth,
  createEmptyMonthlyBank,
  findNearestPreviousMonthBank,
  getMonthKey,
  getNextQuestionId,
  mergeWeekQuestions,
} from '../utils/adminLogic';

export type { MonthlyQuestionBank };

const GAS_URL_STORAGE_KEY = 'ld162_gas_webapp_url';
const LOCAL_RESULTS_KEY = 'ld162_local_submissions';
const MONTHLY_BANKS_KEY = 'ld162_monthly_question_banks_v2';
const ACTIVE_MONTH_KEY = 'ld162_active_contest_month_v3';
const ADMIN_SESSION_KEY = 'ld162_admin_authenticated';
const ADMIN_PASSWORD_KEY = 'ld162_admin_password';

/**
 * URL Google Apps Script Web App được gắn ngầm trực tiếp vào hệ thống.
 * Khi dán URL vào đây, hệ thống tự động ghi toàn bộ dữ liệu bài thi về Google Sheet
 * mà hoàn toàn không cần hiển thị bất kỳ nút cài đặt hay thông tin kỹ thuật nào trên web.
 */
export const DEFAULT_GAS_URL = '';

export function getGasWebAppUrl(): string {
  return DEFAULT_GAS_URL || localStorage.getItem(GAS_URL_STORAGE_KEY) || localStorage.getItem('baocaovien_gas_webapp_url') || '';
}

export function setGasWebAppUrl(url: string): void {
  const trimmed = url.trim();
  if (trimmed) {
    localStorage.setItem(GAS_URL_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(GAS_URL_STORAGE_KEY);
    localStorage.removeItem('baocaovien_gas_webapp_url');
  }
}

export function isAdminAuthenticated(): boolean {
  try {
    return sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAdminAuthenticated(authenticated: boolean): void {
  try {
    if (authenticated) {
      sessionStorage.setItem(ADMIN_SESSION_KEY, 'true');
    } else {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getStoredAdminPassword(): string | null {
  try {
    return localStorage.getItem(ADMIN_PASSWORD_KEY);
  } catch {
    return null;
  }
}

export function setStoredAdminPassword(newPassword: string): void {
  try {
    localStorage.setItem(ADMIN_PASSWORD_KEY, newPassword);
  } catch {
    // ignore storage errors
  }
}

function getAllMonthlyBanksMap(): Record<string, MonthlyQuestionBank> {
  const currentMonth = getCurrentContestMonth();
  const defaultKey = getMonthKey(currentMonth);
  try {
    const raw = localStorage.getItem(MONTHLY_BANKS_KEY);
    const parsed: Record<string, MonthlyQuestionBank> = raw ? JSON.parse(raw) : {};
    if (!parsed[defaultKey]) {
      parsed[defaultKey] = createEmptyMonthlyBank(currentMonth, false);
    }
    return parsed;
  } catch {
    return {
      [defaultKey]: createEmptyMonthlyBank(currentMonth, false),
    };
  }
}

function saveAllMonthlyBanksMap(map: Record<string, MonthlyQuestionBank>): void {
  try {
    localStorage.setItem(MONTHLY_BANKS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getActiveContestMonth(): ContestMonthConfig {
  const currentMonth = getCurrentContestMonth();
  try {
    const raw = localStorage.getItem(ACTIVE_MONTH_KEY);
    if (!raw) return currentMonth;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.month === 'number' &&
      parsed.month >= 1 &&
      parsed.month <= 12 &&
      typeof parsed.year === 'number'
    ) {
      return { month: parsed.month, year: parsed.year };
    }
    return currentMonth;
  } catch {
    return currentMonth;
  }
}

export function setActiveContestMonth(config: ContestMonthConfig | null): void {
  try {
    if (config) {
      localStorage.setItem(ACTIVE_MONTH_KEY, JSON.stringify(config));
    } else {
      localStorage.removeItem(ACTIVE_MONTH_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAvailableContestMonths(): MonthlyQuestionBank[] {
  const map = getAllMonthlyBanksMap();
  return Object.values(map).sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });
}

export function switchActiveContestMonth(targetMonth: ContestMonthConfig): void {
  const map = getAllMonthlyBanksMap();
  const key = getMonthKey(targetMonth);
  if (!map[key]) {
    const nearestPrev = findNearestPreviousMonthBank(map, targetMonth);
    map[key] = cloneMonthlyBankForNewMonth(targetMonth, nearestPrev);
    saveAllMonthlyBanksMap(map);
  }
  setActiveContestMonth(targetMonth);
}

function getActiveMonthBank(): { key: string; bank: MonthlyQuestionBank; allMap: Record<string, MonthlyQuestionBank> } {
  const active = getActiveContestMonth();
  const key = getMonthKey(active);
  const allMap = getAllMonthlyBanksMap();
  if (!allMap[key]) {
    const nearestPrev = findNearestPreviousMonthBank(allMap, active);
    allMap[key] = cloneMonthlyBankForNewMonth(active, nearestPrev);
  }
  return { key, bank: allMap[key], allMap };
}

export function getActiveMonthBankMeta(): MonthlyQuestionBank {
  const { bank } = getActiveMonthBank();
  return bank;
}

export function isActiveMonthBlankNew(): boolean {
  const { bank } = getActiveMonthBank();
  return Boolean(bank.isBlankNewMonth);
}

export function getQuestionsForWeekSync(weekId: WeekId): Question[] {
  const base = MOCK_QUESTIONS[weekId] || MOCK_QUESTIONS['Tuan_1'] || [];
  const { bank } = getActiveMonthBank();
  const custom = bank.customQuestions.filter((q) => q.weekId === weekId);
  const deletedIds = bank.deletedIdsByWeek[weekId] || [];
  const replacedMap = bank.replacedQuestionsByWeek[weekId] || {};
  const customPred = bank.customPredictionsByWeek[weekId] || null;

  return mergeWeekQuestions(base, custom, deletedIds, {
    replaceDefaultChoices: bank.isBlankNewMonth,
    replacedQuestionsMap: replacedMap,
    customPrediction: customPred,
  });
}

export function addCustomQuestion(input: NewQuestionInput): CustomQuestionRecord {
  const { key, bank, allMap } = getActiveMonthBank();
  const currentQuestions = getQuestionsForWeekSync(input.weekId);
  const currentChoiceCount = currentQuestions.filter((q) => q.type !== 'prediction').length;

  const limitCheck = canAddMoreChoiceQuestions(currentChoiceCount);
  if (!limitCheck.allowed) {
    throw new Error(limitCheck.reason || 'Đã đạt giới hạn 20 câu trắc nghiệm cho tuần này.');
  }

  const nextId = getNextQuestionId([...currentQuestions, ...bank.customQuestions]);

  const newRecord: CustomQuestionRecord = {
    id: nextId,
    weekId: input.weekId,
    type: 'choice',
    question: input.question.trim(),
    options: {
      A: input.optionA.trim(),
      B: input.optionB.trim(),
      C: input.optionC.trim(),
      D: input.optionD.trim(),
    },
    correctOption: input.correctOption,
    topic: input.topic.trim() || (bank.isBlankNewMonth ? 'Câu hỏi tháng mới' : 'Câu hỏi bổ sung'),
    explanation: input.explanation.trim() || undefined,
    createdAt: new Date().toLocaleString('vi-VN'),
    isCustom: true,
  };

  bank.customQuestions.push(newRecord);
  allMap[key] = bank;
  saveAllMonthlyBanksMap(allMap);

  return newRecord;
}

export function replaceQuestionInWeek(
  weekId: WeekId,
  targetQuestionId: number,
  input: NewQuestionInput
): CustomQuestionRecord {
  const { key, bank, allMap } = getActiveMonthBank();

  const updatedRecord: CustomQuestionRecord = {
    id: targetQuestionId,
    weekId,
    type: 'choice',
    question: input.question.trim(),
    options: {
      A: input.optionA.trim(),
      B: input.optionB.trim(),
      C: input.optionC.trim(),
      D: input.optionD.trim(),
    },
    correctOption: input.correctOption,
    topic: input.topic.trim() || 'Câu hỏi thay thế',
    explanation: input.explanation.trim() || undefined,
    createdAt: new Date().toLocaleString('vi-VN'),
    isCustom: true,
  };

  const customIndex = bank.customQuestions.findIndex(
    (q) => q.weekId === weekId && q.id === targetQuestionId
  );

  if (customIndex >= 0) {
    bank.customQuestions[customIndex] = updatedRecord;
  } else {
    if (!bank.replacedQuestionsByWeek[weekId]) {
      bank.replacedQuestionsByWeek[weekId] = {};
    }
    bank.replacedQuestionsByWeek[weekId]![targetQuestionId] = updatedRecord;
  }

  allMap[key] = bank;
  saveAllMonthlyBanksMap(allMap);
  return updatedRecord;
}

export function updateWeekPredictionQuestion(
  weekId: WeekId,
  questionText: string,
  explanation?: string
): Question {
  const base = MOCK_QUESTIONS[weekId] || MOCK_QUESTIONS['Tuan_1'] || [];
  const basePred = base.find((q) => q.type === 'prediction');
  const updated: Question = {
    id: basePred?.id || 21,
    type: 'prediction',
    question: questionText.trim(),
    predictionPrompt: basePred?.predictionPrompt,
    topic: basePred?.topic || 'Dự đoán số người trả lời đúng',
    explanation: explanation?.trim() || basePred?.explanation,
  };

  const { key, bank, allMap } = getActiveMonthBank();
  bank.customPredictionsByWeek[weekId] = updated;
  allMap[key] = bank;
  saveAllMonthlyBanksMap(allMap);
  return updated;
}

export function getPreviewForNewMonth(targetMonth: ContestMonthConfig): {
  sourceMonth: ContestMonthConfig | null;
  alreadyExists: boolean;
} {
  const allMap = getAllMonthlyBanksMap();
  const key = getMonthKey(targetMonth);
  const nearestPrev = findNearestPreviousMonthBank(allMap, targetMonth);
  return {
    sourceMonth: nearestPrev ? { month: nearestPrev.month, year: nearestPrev.year } : null,
    alreadyExists: Boolean(allMap[key]),
  };
}

export function startNewMonthQuestionCycle(nextMonth: ContestMonthConfig): {
  createdBank: MonthlyQuestionBank;
  sourceMonth: ContestMonthConfig | null;
} {
  const allMap = getAllMonthlyBanksMap();
  const nextKey = getMonthKey(nextMonth);
  const nearestPrev = findNearestPreviousMonthBank(allMap, nextMonth);

  // Tháng tiếp theo lấy bộ câu hỏi của tháng trước gần nhất làm nền; bản sao độc lập cho từng tháng
  const createdBank = cloneMonthlyBankForNewMonth(nextMonth, nearestPrev);
  allMap[nextKey] = createdBank;
  saveAllMonthlyBanksMap(allMap);
  setActiveContestMonth(nextMonth);

  return {
    createdBank,
    sourceMonth: nearestPrev ? { month: nearestPrev.month, year: nearestPrev.year } : null,
  };
}

export function deleteQuestionForWeek(weekId: WeekId, questionId: number): void {
  const { key, bank, allMap } = getActiveMonthBank();
  const isCustom = bank.customQuestions.some(
    (q) => q.weekId === weekId && q.id === questionId
  );

  if (isCustom) {
    bank.customQuestions = bank.customQuestions.filter(
      (q) => !(q.weekId === weekId && q.id === questionId)
    );
  } else {
    const list = bank.deletedIdsByWeek[weekId] || [];
    if (!list.includes(questionId)) {
      bank.deletedIdsByWeek[weekId] = [...list, questionId];
    }
  }

  if (bank.replacedQuestionsByWeek[weekId]) {
    delete bank.replacedQuestionsByWeek[weekId]![questionId];
  }

  allMap[key] = bank;
  saveAllMonthlyBanksMap(allMap);
}

export function resetWeekQuestionsToDefault(weekId: WeekId): void {
  const { key, bank, allMap } = getActiveMonthBank();
  bank.customQuestions = bank.customQuestions.filter((q) => q.weekId !== weekId);
  delete bank.deletedIdsByWeek[weekId];
  delete bank.replacedQuestionsByWeek[weekId];
  delete bank.customPredictionsByWeek[weekId];

  // Khi khôi phục mặc định cho tuần, trả lại bộ 20 câu mặc định ban đầu
  if (bank.isBlankNewMonth) {
    const remainingWeeksHaveNoCustom = bank.customQuestions.length === 0;
    if (remainingWeeksHaveNoCustom && key === getMonthKey(getCurrentContestMonth())) {
      bank.isBlankNewMonth = false;
    }
  }

  allMap[key] = bank;
  saveAllMonthlyBanksMap(allMap);
}

/**
 * Kiểm tra kết nối tới GAS Web App
 */
export async function testGasConnection(url?: string): Promise<{ success: boolean; message: string; latencyMs?: number }> {
  const targetUrl = url || getGasWebAppUrl();
  if (!targetUrl) {
    return {
      success: false,
      message: 'Chưa cấu hình URL Google Apps Script Web App.'
    };
  }

  const start = Date.now();
  try {
    const pingUrl = `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}action=ping&_t=${Date.now()}`;
    const response = await fetch(pingUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    });

    const latencyMs = Date.now() - start;
    if (!response.ok) {
      return {
        success: false,
        message: `Máy chủ trả về mã lỗi HTTP ${response.status}`,
        latencyMs
      };
    }

    const data = await response.json();
    if (data.success) {
      return {
        success: true,
        message: data.message || 'Kết nối Google Apps Script thành công!',
        latencyMs
      };
    } else {
      return {
        success: false,
        message: data.error || 'Google Apps Script trả về lỗi logic.',
        latencyMs
      };
    }
  } catch (error: any) {
    return {
      success: false,
      message: error.message?.includes('Failed to fetch')
        ? 'Không thể kết nối (CORS hoặc URL chưa bật quyền "Anyone / Bất kỳ ai"). Hãy kiểm tra lại phân quyền deploy!'
        : `Lỗi kết nối: ${error.message || 'Không xác định'}`
    };
  }
}

/**
 * Tự động yêu cầu GAS tạo bảng tính mẫu
 */
export async function requestInitSheets(url?: string): Promise<{ success: boolean; message: string }> {
  const targetUrl = url || getGasWebAppUrl();
  if (!targetUrl) {
    return { success: false, message: 'Vui lòng nhập URL Google Apps Script trước!' };
  }

  try {
    const initUrl = `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}action=initSheets&_t=${Date.now()}`;
    const response = await fetch(initUrl);
    const data = await response.json();
    return {
      success: data.success,
      message: data.message || data.details || 'Khởi tạo thành công!'
    };
  } catch (error: any) {
    return {
      success: false,
      message: `Lỗi khởi tạo sheet: ${error.message}`
    };
  }
}

/**
 * Lấy danh sách câu hỏi cho tuần thi (bao gồm câu hỏi do Quản trị viên thêm mới)
 */
export async function fetchQuestions(weekId: WeekId): Promise<{ questions: Question[]; fromLiveGas: boolean }> {
  const gasUrl = getGasWebAppUrl();
  const { bank } = getActiveMonthBank();
  const custom = bank.customQuestions.filter((q) => q.weekId === weekId);
  const deletedIds = bank.deletedIdsByWeek[weekId] || [];
  const replacedMap = bank.replacedQuestionsByWeek[weekId] || {};
  const customPred = bank.customPredictionsByWeek[weekId] || null;

  if (gasUrl) {
    try {
      const url = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}action=getQuestions&week=${weekId}&_t=${Date.now()}`;
      const response = await fetch(url);
      if (response.ok) {
        const json = await response.json();
        if (json.success && Array.isArray(json.questions) && json.questions.length > 0) {
          return {
            questions: mergeWeekQuestions(json.questions, custom, deletedIds, {
              replaceDefaultChoices: bank.isBlankNewMonth,
              replacedQuestionsMap: replacedMap,
              customPrediction: customPred,
            }),
            fromLiveGas: true
          };
        }
      }
    } catch (err) {
      console.warn('Lỗi tải câu hỏi từ GAS Web App, chuyển sang ngân hàng dự phòng:', err);
    }
  }

  // Fallback sang ngân hàng câu hỏi của đợt thi hiện tại
  const fallback = getQuestionsForWeekSync(weekId);
  return {
    questions: fallback,
    fromLiveGas: false
  };
}

/**
 * Nộp bài thi
 */
export async function submitQuizAnswers(params: {
  weekId: WeekId;
  candidate: Candidate;
  answers: AnswerRecord;
  timeTakenSeconds: number;
  questions: Question[];
}): Promise<SubmissionResult> {
  const { weekId, candidate, answers, timeTakenSeconds, questions } = params;
  const gasUrl = getGasWebAppUrl();
  const weekInfo = WEEKS_DATA.find(w => w.id === weekId);
  const weekTitle = weekInfo ? weekInfo.title : weekId;
  const predictionQuestion = questions.find(q => q.type === 'prediction');
  const rawPred = predictionQuestion ? answers[predictionQuestion.id] : (answers[21] !== undefined ? answers[21] : answers[20]);
  const predictedCorrectAnswers = rawPred ? parseInt(String(rawPred), 10) || 0 : undefined;

  // Nếu có cấu hình GAS URL, thử nộp bài qua GAS để ghi vào Google Sheet
  if (gasUrl) {
    try {
      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8' // GAS Web App hoạt động tốt nhất với text/plain tránh CORS preflight OPTIONS
        },
        body: JSON.stringify({
          week: weekId,
          candidate,
          answers,
          timeTakenSeconds,
          predictedCorrectAnswers,
          predictedParticipants: predictedCorrectAnswers // Tương thích ngược
        })
      });

      if (response.ok) {
        const json = await response.json();
        if (json.success && json.result) {
          const res = json.result;
          const finalResult: SubmissionResult = {
            candidate,
            weekId,
            weekTitle,
            score: res.score,
            maxScore: res.maxScore || 100,
            correctCount: res.correctCount,
            totalQuestions: res.totalQuestions || questions.length,
            timeTakenSeconds: res.timeTakenSeconds,
            submittedAt: res.submittedAt || new Date().toLocaleString('vi-VN'),
            predictedCorrectAnswers: res.predictedCorrectAnswers || res.predictedParticipants || predictedCorrectAnswers,
            rank: res.rank,
            reviews: res.reviews,
            syncedToGoogleSheet: true
          };
          saveLocalSubmission(finalResult);
          return finalResult;
        }
      }
    } catch (e) {
      console.warn('Không thể gửi bài lên GAS, chuyển sang chấm điểm cục bộ:', e);
    }
  }

  // Chấm điểm cục bộ khi không có GAS hoặc khi GAS bị lỗi mạng
  let correctCount = 0;
  const choiceQuestions = questions.filter(q => q.type !== 'prediction');
  
  const reviews = questions.map(q => {
    if (q.type === 'prediction') {
      const predVal = answers[q.id] ? parseInt(String(answers[q.id]), 10) || 0 : 0;
      return {
        questionId: q.id,
        question: q.question,
        type: 'prediction' as const,
        userAnswer: `${predVal.toLocaleString('vi-VN')} người`,
        correctAnswer: 'Số lượng thực tế do BTC công bố',
        isCorrect: true,
        predictedValue: predVal,
        explanation: q.explanation || 'Câu dự đoán số người trả lời đúng các câu trắc nghiệm dùng để xếp hạng phân định giải thưởng.'
      };
    }

    const userAns = answers[q.id];
    const correctAns = q.correctOption || 'A';
    const isCorrect = userAns === correctAns;
    if (isCorrect) correctCount++;
    return {
      questionId: q.id,
      question: q.question,
      type: 'choice' as const,
      options: q.options,
      userAnswer: userAns,
      correctAnswer: correctAns,
      isCorrect,
      explanation: q.explanation || 'Đáp án chính xác theo tài liệu Lịch sử truyền thống Lữ đoàn 162 (Vùng 4 Hải quân).'
    };
  });

  const totalChoiceQuestions = choiceQuestions.length > 0 ? choiceQuestions.length : 20;
  const score = Math.round((correctCount / totalChoiceQuestions) * 100);
  const now = new Date();
  const submittedAt = `${now.toLocaleDateString('vi-VN')} ${now.toLocaleTimeString('vi-VN')}`;

  const localResult: SubmissionResult = {
    candidate,
    weekId,
    weekTitle,
    score,
    maxScore: 100,
    correctCount,
    totalQuestions: questions.length,
    timeTakenSeconds,
    submittedAt,
    predictedCorrectAnswers,
    reviews,
    rank: estimateRank(weekId, score, timeTakenSeconds),
    syncedToGoogleSheet: false
  };

  saveLocalSubmission(localResult);
  return localResult;
}

/**
 * Lấy toàn bộ danh sách kết quả cho Quản trị viên (GAS + Local + Dữ liệu mẫu)
 */
export async function fetchAllAdminResults(): Promise<{ rows: AdminResultRow[]; fromLiveGas: boolean }> {
  const gasUrl = getGasWebAppUrl();
  const weekTitleMap: Record<string, string> = {};
  WEEKS_DATA.forEach((w) => {
    weekTitleMap[w.id] = w.title;
  });

  const localSubmissions = getLocalSubmissions();
  let remoteSubmissions: Array<Partial<LeaderboardEntry> & { phoneOrId?: string; weekId?: WeekId }> = [];
  let fromLiveGas = false;

  if (gasUrl) {
    try {
      const resultsByWeek = await Promise.all(
        WEEKS_DATA.map(async (w) => {
          const url = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}action=getAllSubmissions&week=${w.id}&_t=${Date.now()}`;
          const res = await fetch(url);
          if (!res.ok) return [];
          const json = await res.json();
          return json.success && Array.isArray(json.submissions) ? json.submissions : [];
        })
      );
      remoteSubmissions = resultsByWeek.flat();
      if (remoteSubmissions.length > 0) {
        fromLiveGas = true;
      }
    } catch (e) {
      console.warn('Không thể tải kết quả từ GAS cho quản trị viên, dùng dữ liệu cục bộ:', e);
    }
  }

  const rows = buildAdminResultsList({
    localSubmissions,
    remoteSubmissions,
    mockLeaderboard: MOCK_LEADERBOARD,
    weekTitleMap,
  });

  return { rows, fromLiveGas };
}

/**
 * Lấy bảng xếp hạng (kết hợp dữ liệu từ GAS nếu có + dữ liệu mẫu và nộp gần đây)
 */
export async function fetchLeaderboard(weekId: WeekId): Promise<LeaderboardEntry[]> {
  const gasUrl = getGasWebAppUrl();

  if (gasUrl) {
    try {
      const url = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}action=getLeaderboard&week=${weekId}&_t=${Date.now()}`;
      const response = await fetch(url);
      if (response.ok) {
        const json = await response.json();
        if (json.success && Array.isArray(json.leaderboard) && json.leaderboard.length > 0) {
          return json.leaderboard;
        }
      }
    } catch (e) {
      console.warn('Lỗi đọc bảng xếp hạng từ GAS, dùng dữ liệu mẫu:', e);
    }
  }

  // Kết hợp mock data và bài thi vừa nộp cục bộ
  const localList = getLocalSubmissions().filter(s => s.weekId === weekId);
  const localEntries: LeaderboardEntry[] = localList.map((s, idx) => ({
    rank: idx + 1,
    fullName: s.candidate.fullName,
    unit: s.candidate.unit,
    score: s.score,
    correctCount: s.correctCount,
    totalQuestions: s.totalQuestions,
    timeTakenSeconds: s.timeTakenSeconds,
    submittedAt: s.submittedAt,
    weekId: s.weekId,
    predictedCorrectAnswers: s.predictedCorrectAnswers || (s as any).predictedParticipants
  }));

  const mockFiltered = MOCK_LEADERBOARD.filter(m => m.weekId === weekId);
  const combined = [...localEntries, ...mockFiltered];

  // Sắp xếp điểm cao -> thấp, thời gian ít -> nhiều
  combined.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.timeTakenSeconds - b.timeTakenSeconds;
  });

  // Đánh lại rank 1..N
  return combined.map((entry, index) => ({
    ...entry,
    rank: index + 1
  }));
}

function saveLocalSubmission(result: SubmissionResult) {
  try {
    const list = getLocalSubmissions();
    list.unshift(result);
    localStorage.setItem(LOCAL_RESULTS_KEY, JSON.stringify(list.slice(0, 100)));
  } catch (e) {
    console.error('Không thể lưu kết quả vào localStorage:', e);
  }
}

export function getLocalSubmissions(): SubmissionResult[] {
  try {
    const raw = localStorage.getItem(LOCAL_RESULTS_KEY) || localStorage.getItem('baocaovien_local_submissions');
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export function deleteLocalSubmissionByIndex(submittedAt: string, fullName: string): void {
  const list = getLocalSubmissions().filter(
    (item) => !(item.submittedAt === submittedAt && item.candidate.fullName === fullName)
  );
  localStorage.setItem(LOCAL_RESULTS_KEY, JSON.stringify(list));
}

export function clearLocalSubmissions(): void {
  localStorage.removeItem(LOCAL_RESULTS_KEY);
  localStorage.removeItem('baocaovien_local_submissions');
}

function estimateRank(weekId: WeekId, score: number, timeTakenSeconds: number): number {
  const mockEntries = MOCK_LEADERBOARD.filter(m => m.weekId === weekId);
  let countBetter = 0;
  for (const m of mockEntries) {
    if (m.score > score || (m.score === score && m.timeTakenSeconds < timeTakenSeconds)) {
      countBetter++;
    }
  }
  return countBetter + 1;
}
