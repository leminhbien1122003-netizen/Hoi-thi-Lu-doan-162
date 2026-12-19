/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Edit3,
  Eye,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Users,
  BookOpen,
  AlertTriangle,
  X,
} from 'lucide-react';
import { Question, WeekId } from '../types';
import { WEEKS_DATA } from '../data/mockData';
import {
  AdminResultRow,
  ContestMonthConfig,
  getCurrentContestMonth,
  MAX_CHOICE_QUESTIONS_PER_WEEK,
  canAddMoreChoiceQuestions,
  computeAdminStats,
  filterAndSortAdminResults,
  formatMonthYearLabel,
  getMonthKey,
  getNextContestMonth,
  NewQuestionInput,
  validateNewQuestionInput,
} from '../utils/adminLogic';
import {
  addCustomQuestion,
  deleteLocalSubmissionByIndex,
  deleteQuestionForWeek,
  fetchAllAdminResults,
  getActiveContestMonth,
  getActiveMonthBankMeta,
  getAvailableContestMonths,
  getPreviewForNewMonth,
  getQuestionsForWeekSync,
  MonthlyQuestionBank,
  replaceQuestionInWeek,
  resetWeekQuestionsToDefault,
  setAdminAuthenticated,
  setStoredAdminPassword,
  startNewMonthQuestionCycle,
  switchActiveContestMonth,
  updateWeekPredictionQuestion,
} from '../services/gasApi';

interface AdminDashboardProps {
  onLogout: () => void;
  onBackToExam: () => void;
  onOpenGasModal: () => void;
  onOpenGoogleSheetsPage: () => void;
  onQuestionsChanged: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onLogout,
  onBackToExam,
  onOpenGasModal,
  onOpenGoogleSheetsPage,
  onQuestionsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<'results' | 'questions'>('results');

  // Results state
  const [results, setResults] = useState<AdminResultRow[]>([]);
  const [isLoadingResults, setIsLoadingResults] = useState<boolean>(true);
  const [fromLiveGas, setFromLiveGas] = useState<boolean>(false);
  const [weekFilter, setWeekFilter] = useState<WeekId | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'score_desc' | 'time_asc' | 'recent'>('score_desc');
  const [selectedResult, setSelectedResult] = useState<AdminResultRow | null>(null);

  // Questions & monthly cycle state
  const [activeMonth, setActiveMonth] = useState<ContestMonthConfig>(() =>
    getActiveContestMonth()
  );
  const [availableMonths, setAvailableMonths] = useState<MonthlyQuestionBank[]>(() =>
    getAvailableContestMonths()
  );
  const [activeBankMeta, setActiveBankMeta] = useState<MonthlyQuestionBank>(() =>
    getActiveMonthBankMeta()
  );
  const [targetMonth, setTargetMonth] = useState<ContestMonthConfig>(() => {
    const months = getAvailableContestMonths();
    const latest = months[months.length - 1] || getActiveContestMonth();
    return getNextContestMonth({ month: latest.month, year: latest.year });
  });
  const [confirmNewMonthOpen, setConfirmNewMonthOpen] = useState<boolean>(false);
  const [monthBannerFeedback, setMonthBannerFeedback] = useState<string>('');

  const [questionWeekId, setQuestionWeekId] = useState<WeekId>('Tuan_1');
  const [weekQuestions, setWeekQuestions] = useState<Question[]>([]);
  const [questionSearch, setQuestionSearch] = useState<string>('');
  const [questionText, setQuestionText] = useState<string>('');
  const [optionA, setOptionA] = useState<string>('');
  const [optionB, setOptionB] = useState<string>('');
  const [optionC, setOptionC] = useState<string>('');
  const [optionD, setOptionD] = useState<string>('');
  const [correctOption, setCorrectOption] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [topic, setTopic] = useState<string>('');
  const [explanation, setExplanation] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [formSuccess, setFormSuccess] = useState<string>('');

  // Replace / edit single choice question state
  const [replacingTarget, setReplacingTarget] = useState<{
    id: number;
    indexNumber: number;
    originalQuestion: string;
  } | null>(null);
  const [swapTargetId, setSwapTargetId] = useState<number>(1);

  // Inline edit for the single prediction question
  const [editingPrediction, setEditingPrediction] = useState<boolean>(false);
  const [predictionDraftText, setPredictionDraftText] = useState<string>('');

  // Change password modal
  const [showPasswordModal, setShowPasswordModal] = useState<boolean>(false);
  const [newPasswordInput, setNewPasswordInput] = useState<string>('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState<string>('');
  const [passwordFeedback, setPasswordFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadResults = async () => {
    setIsLoadingResults(true);
    try {
      const data = await fetchAllAdminResults();
      setResults(data.rows);
      setFromLiveGas(data.fromLiveGas);
    } catch (err) {
      console.error('Lỗi tải danh sách kết quả:', err);
    } finally {
      setIsLoadingResults(false);
    }
  };

  const loadQuestionsForWeek = (wId: WeekId) => {
    const loaded = getQuestionsForWeekSync(wId);
    setWeekQuestions(loaded);
    setActiveBankMeta(getActiveMonthBankMeta());
    setAvailableMonths(getAvailableContestMonths());
    setEditingPrediction(false);
    const firstChoice = loaded.find((q) => q.type !== 'prediction');
    if (firstChoice) {
      setSwapTargetId(firstChoice.id);
    }
  };

  useEffect(() => {
    loadResults();
  }, []);

  useEffect(() => {
    loadQuestionsForWeek(questionWeekId);
    setReplacingTarget(null);
  }, [questionWeekId]);

  const filteredResults = useMemo(() => {
    return filterAndSortAdminResults(results, {
      weekFilter,
      searchQuery,
      sortBy,
    });
  }, [results, weekFilter, searchQuery, sortBy]);

  const stats = useMemo(() => computeAdminStats(filteredResults), [filteredResults]);

  const filteredWeekQuestions = useMemo(() => {
    const q = questionSearch.trim().toLowerCase();
    if (!q) return weekQuestions;
    return weekQuestions.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        (item.topic || '').toLowerCase().includes(q)
    );
  }, [weekQuestions, questionSearch]);

  const formatWeekLabel = (wId: string) => wId.replace('Tuan_', 'Tuần ');

  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleDeleteLocalResult = (row: AdminResultRow) => {
    if (row.source !== 'local') return;
    if (!window.confirm(`Xóa kết quả thi của "${row.fullName}"?`)) return;
    deleteLocalSubmissionByIndex(row.submittedAt, row.fullName);
    loadResults();
  };

  const clearQuestionFormInputs = () => {
    setQuestionText('');
    setOptionA('');
    setOptionB('');
    setOptionC('');
    setOptionD('');
    setCorrectOption('A');
    setTopic('');
    setExplanation('');
  };

  const handleStartReplaceQuestion = (q: Question, indexNumber: number) => {
    setFormError('');
    setFormSuccess('');
    setReplacingTarget({
      id: q.id,
      indexNumber,
      originalQuestion: q.question,
    });
    setQuestionText(q.question);
    setOptionA(q.options?.A || '');
    setOptionB(q.options?.B || '');
    setOptionC(q.options?.C || '');
    setOptionD(q.options?.D || '');
    setCorrectOption(q.correctOption || 'A');
    setTopic(q.topic || '');
    setExplanation(q.explanation || '');
  };

  const handleCancelReplaceQuestion = () => {
    setReplacingTarget(null);
    clearQuestionFormInputs();
    setFormError('');
  };

  const handleAddOrReplaceQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    setFormSuccess('');

    const input: NewQuestionInput = {
      weekId: questionWeekId,
      question: questionText,
      optionA,
      optionB,
      optionC,
      optionD,
      correctOption,
      topic,
      explanation,
    };

    const validationError = validateNewQuestionInput(input);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    const choiceQuestionsNow = weekQuestions.filter((q) => q.type !== 'prediction');
    const isAtChoiceLimit = choiceQuestionsNow.length >= MAX_CHOICE_QUESTIONS_PER_WEEK;

    try {
      if (replacingTarget) {
        replaceQuestionInWeek(questionWeekId, replacingTarget.id, input);
        const updated = getQuestionsForWeekSync(questionWeekId);
        const choiceTotal = updated.filter((q) => q.type !== 'prediction').length;
        const replacedIndex = replacingTarget.indexNumber;

        setFormError('');
        setWeekQuestions(updated);
        setReplacingTarget(null);
        clearQuestionFormInputs();
        onQuestionsChanged();

        setFormSuccess(
          `Đã thay thế Câu ${replacedIndex} bằng câu hỏi mới trong ${formatWeekLabel(questionWeekId)} (${choiceTotal}/${MAX_CHOICE_QUESTIONS_PER_WEEK} câu trắc nghiệm + 1 câu dự đoán).`
        );
        return;
      }

      if (isAtChoiceLimit) {
        const chosenIndex = choiceQuestionsNow.findIndex((q) => q.id === swapTargetId);
        const targetObj = chosenIndex >= 0 ? choiceQuestionsNow[chosenIndex] : choiceQuestionsNow[0];
        if (!targetObj) {
          setFormError('Vui lòng chọn câu hỏi cần thay thế.');
          return;
        }
        const displayIdx = chosenIndex >= 0 ? chosenIndex + 1 : 1;
        replaceQuestionInWeek(questionWeekId, targetObj.id, input);
        const updated = getQuestionsForWeekSync(questionWeekId);

        setFormError('');
        setWeekQuestions(updated);
        clearQuestionFormInputs();
        onQuestionsChanged();

        setFormSuccess(
          `Đã bổ sung câu hỏi mới thay thế cho Câu ${displayIdx} trong ${formatWeekLabel(questionWeekId)} (vẫn giữ đủ 20/20 câu trắc nghiệm + 1 câu dự đoán).`
        );
        return;
      }

      const limitCheck = canAddMoreChoiceQuestions(choiceQuestionsNow.length);
      if (!limitCheck.allowed) {
        setFormError(limitCheck.reason || 'Đã đạt giới hạn tối đa 20 câu trắc nghiệm.');
        return;
      }

      addCustomQuestion(input);
      const updated = getQuestionsForWeekSync(questionWeekId);
      const newChoiceTotal = updated.filter((q) => q.type !== 'prediction').length;

      setFormError('');
      setWeekQuestions(updated);
      clearQuestionFormInputs();
      onQuestionsChanged();

      setFormSuccess(
        `Đã lưu câu hỏi mới vào ${formatWeekLabel(questionWeekId)} (${newChoiceTotal}/${MAX_CHOICE_QUESTIONS_PER_WEEK} câu trắc nghiệm + 1 câu dự đoán).`
      );
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu câu hỏi.');
    }
  };

  const handleSwitchMonth = (monthKey: string) => {
    const found = availableMonths.find((m) => getMonthKey(m) === monthKey);
    if (!found) return;
    const config = { month: found.month, year: found.year };
    switchActiveContestMonth(config);
    setActiveMonth(config);
    setReplacingTarget(null);
    clearQuestionFormInputs();
    setFormError('');
    setFormSuccess('');
    loadQuestionsForWeek(questionWeekId);
    onQuestionsChanged();
    const sourceText = found.inheritedFromMonth
      ? `Bộ câu hỏi kế thừa từ ${formatMonthYearLabel(found.inheritedFromMonth)}`
      : 'Bộ câu hỏi có sẵn';
    setMonthBannerFeedback(
      `Đang mở bộ câu hỏi của ${formatMonthYearLabel(config)} (${sourceText}). Mọi thay đổi chỉ áp dụng cho đúng tuần và tháng đang chọn.`
    );
  };

  const handleConfirmNewMonth = () => {
    const { sourceMonth } = startNewMonthQuestionCycle(targetMonth);
    setActiveMonth(targetMonth);
    setTargetMonth(getNextContestMonth(targetMonth));
    setConfirmNewMonthOpen(false);
    setReplacingTarget(null);
    clearQuestionFormInputs();
    setFormError('');
    setFormSuccess('');
    loadQuestionsForWeek(questionWeekId);
    onQuestionsChanged();
    setMonthBannerFeedback(
      sourceMonth
        ? `Đã tạo ${formatMonthYearLabel(targetMonth)} bằng cách lấy toàn bộ bộ câu hỏi của tháng trước gần nhất (${formatMonthYearLabel(sourceMonth)}). Bạn có thể thêm, sửa hoặc thay thế câu hỏi riêng cho từng tuần của tháng này.`
        : `Đã tạo ${formatMonthYearLabel(targetMonth)} với bộ câu hỏi mặc định ban đầu. Mọi thêm/sửa chỉ áp dụng riêng cho đúng tuần và tháng đang chọn.`
    );
  };

  const handleSavePredictionQuestion = () => {
    if (!predictionDraftText.trim()) return;
    updateWeekPredictionQuestion(questionWeekId, predictionDraftText.trim());
    loadQuestionsForWeek(questionWeekId);
    onQuestionsChanged();
    setFormSuccess(`Đã cập nhật câu dự đoán cho ${formatWeekLabel(questionWeekId)}.`);
  };

  const handleDeleteQuestion = (qId: number, qTitle: string) => {
    if (!window.confirm(`Xóa câu hỏi "${qTitle.slice(0, 60)}..." khỏi ${formatWeekLabel(questionWeekId)}?`)) {
      return;
    }
    deleteQuestionForWeek(questionWeekId, qId);
    if (replacingTarget?.id === qId) {
      handleCancelReplaceQuestion();
    }
    loadQuestionsForWeek(questionWeekId);
    onQuestionsChanged();
  };

  const handleResetWeekQuestions = () => {
    if (!window.confirm(`Khôi phục toàn bộ câu hỏi mặc định ban đầu cho ${formatWeekLabel(questionWeekId)}? Các câu hỏi thêm mới hoặc thay thế trong tuần này sẽ bị hoàn tác.`)) {
      return;
    }
    resetWeekQuestionsToDefault(questionWeekId);
    handleCancelReplaceQuestion();
    loadQuestionsForWeek(questionWeekId);
    onQuestionsChanged();
    setFormSuccess(`Đã khôi phục ngân hàng câu hỏi ban đầu cho ${formatWeekLabel(questionWeekId)}.`);
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasswordInput.length < 4) {
      setPasswordFeedback({ type: 'err', text: 'Mật khẩu mới cần tối thiểu 4 ký tự.' });
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordFeedback({ type: 'err', text: 'Mật khẩu xác nhận không khớp.' });
      return;
    }
    setStoredAdminPassword(newPasswordInput);
    setPasswordFeedback({ type: 'ok', text: 'Đã cập nhật mật khẩu quản trị thành công!' });
    setNewPasswordInput('');
    setConfirmPasswordInput('');
  };

  const handleLogoutClick = () => {
    setAdminAuthenticated(false);
    onLogout();
  };

  const customQuestionCount = weekQuestions.filter((q) => (q as any).isCustom).length;
  const choiceQuestionsOnly = weekQuestions.filter((q) => q.type !== 'prediction');
  const choiceQuestionCount = choiceQuestionsOnly.length;
  const predictionQuestionCount = weekQuestions.filter((q) => q.type === 'prediction').length;
  const isChoiceLimitReached = choiceQuestionCount >= MAX_CHOICE_QUESTIONS_PER_WEEK;
  const selectedSwapIndex = Math.max(
    1,
    choiceQuestionsOnly.findIndex((q) => q.id === swapTargetId) + 1
  );
  const isDefaultOngoingMonth =
    getMonthKey(activeMonth) === getMonthKey(getCurrentContestMonth());
  const newMonthPreview = getPreviewForNewMonth(targetMonth);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Top Management Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 md:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <button
              type="button"
              onClick={onBackToExam}
              className="inline-flex items-center gap-1 font-semibold text-[#133E87] hover:underline cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Trang thi</span>
            </button>
            <span aria-hidden="true">/</span>
            <span>Quản trị Hội thi</span>
            <span aria-hidden="true">·</span>
            <span>{fromLiveGas ? 'Đang đồng bộ Google Sheets' : 'Lưu trữ trình duyệt & dữ liệu hội thi'}</span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-[#0B2545]">
            Bảng Điều Khiển Quản Trị
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenGasModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Google Sheets</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPasswordFeedback(null);
              setShowPasswordModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-4 h-4 text-[#133E87]" />
            <span>Đổi mật khẩu</span>
          </button>

          <button
            type="button"
            onClick={handleLogoutClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('results')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'results'
              ? 'bg-[#0B2545] text-amber-300'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Kết quả người thi ({results.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('questions')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'questions'
              ? 'bg-[#0B2545] text-amber-300'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Thêm & Quản lý câu hỏi</span>
        </button>
      </div>

      {/* TAB 1: EXAM RESULTS */}
      {activeTab === 'results' && (
        <div className="space-y-5">
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs font-medium text-slate-500">Tổng lượt dự thi</div>
              <div className="text-2xl font-bold text-[#0B2545] mt-1 tabular-nums font-mono">
                {stats.totalSubmissions}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs font-medium text-slate-500">Điểm trung bình</div>
              <div className="text-2xl font-bold text-[#133E87] mt-1 tabular-nums font-mono">
                {stats.averageScore}/100
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs font-medium text-slate-500">Điểm cao nhất</div>
              <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums font-mono">
                {stats.highestScore}/100
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs font-medium text-slate-500">Tỷ lệ đạt (từ 70 điểm)</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums font-mono">
                {stats.passRate}%
              </div>
            </div>
          </div>

          {/* Filter & Action Toolbar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  aria-label="Tìm kiếm thí sinh theo tên, đơn vị hoặc mã quân nhân"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo họ tên, đơn vị, SĐT/Mã QN..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                />
              </div>

              <select
                aria-label="Lọc theo tuần thi"
                value={weekFilter}
                onChange={(e) => setWeekFilter(e.target.value as WeekId | 'ALL')}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium text-slate-700 focus:ring-2 focus:ring-[#133E87] outline-none"
              >
                <option value="ALL">Tất cả tuần thi</option>
                {WEEKS_DATA.map((w) => (
                  <option key={w.id} value={w.id}>
                    Tuần {w.weekNumber}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sắp xếp kết quả"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'score_desc' | 'time_asc' | 'recent')}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium text-slate-700 focus:ring-2 focus:ring-[#133E87] outline-none"
              >
                <option value="score_desc">Điểm cao đến thấp</option>
                <option value="time_asc">Thời gian nhanh nhất</option>
                <option value="recent">Mới nộp gần nhất</option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={loadResults}
                disabled={isLoadingResults}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingResults ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>

              <button
                type="button"
                onClick={onOpenGoogleSheetsPage}
                disabled={isLoadingResults}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Xuất Google Sheets</span>
              </button>
            </div>
          </div>

          {/* Results Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {isLoadingResults ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Đang tải dữ liệu kết quả thi...
              </div>
            ) : filteredResults.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Users className="w-10 h-10 text-slate-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-800">
                  Không tìm thấy bài thi nào phù hợp
                </div>
                <p className="text-xs text-slate-500">
                  Thử thay đổi từ khóa tìm kiếm hoặc chọn tuần thi khác.
                </p>
                {(searchQuery || weekFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setWeekFilter('ALL');
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-[#0B2545] text-amber-300 cursor-pointer"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">
                      <th className="py-3 px-4 w-12">#</th>
                      <th className="py-3 px-4">Thí sinh / Đơn vị</th>
                      <th className="py-3 px-4">Tuần thi</th>
                      <th className="py-3 px-4 text-right">Điểm</th>
                      <th className="py-3 px-4 text-right">Đúng TN</th>
                      <th className="py-3 px-4 text-right">Thời gian</th>
                      <th className="py-3 px-4 text-right">Dự đoán</th>
                      <th className="py-3 px-4">Thời điểm nộp</th>
                      <th className="py-3 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredResults.map((row, idx) => {
                      const isPass = row.score >= 70;
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{row.fullName}</div>
                            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                              <span>{row.unit}</span>
                              {row.phoneOrId && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">{row.phoneOrId}</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                            {formatWeekLabel(row.weekId)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                            <span className={isPass ? 'text-emerald-700' : 'text-amber-700'}>
                              {row.score}
                            </span>
                            <span className="text-xs text-slate-400 font-normal">/100</span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {row.correctCount}/{row.choiceTotal}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {formatSeconds(row.timeTakenSeconds)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {row.predictedCorrectAnswers
                              ? `${row.predictedCorrectAnswers.toLocaleString('vi-VN')} người`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 font-mono whitespace-nowrap tabular-nums">
                            {row.submittedAt || '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedResult(row)}
                                aria-label={`Xem chi tiết bài thi của ${row.fullName}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold text-[#133E87] bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Chi tiết</span>
                              </button>

                              {row.source === 'local' && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLocalResult(row)}
                                  aria-label={`Xóa kết quả của ${row.fullName}`}
                                  className="p-1.5 rounded-md text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ADD & MANAGE QUESTIONS */}
      {activeTab === 'questions' && (
        <div className="space-y-5">
          {/* Monthly Contest Cycle Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 md:p-5 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#0B2545] text-amber-300 flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-[#0B2545]">
                      Đợt thi đang chọn: {formatMonthYearLabel(activeMonth)}{' '}
                      {isDefaultOngoingMonth
                        ? '(Tháng mặc định)'
                        : activeBankMeta.inheritedFromMonth
                        ? `(Lấy từ ${formatMonthYearLabel(activeBankMeta.inheritedFromMonth)})`
                        : '(Bộ đã lưu)'}
                    </h3>
                    <span className="text-xs font-medium text-slate-500">
                      · Tối đa {MAX_CHOICE_QUESTIONS_PER_WEEK} câu trắc nghiệm + 1 câu dự đoán / tuần
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Câu hỏi thêm mới, sửa hoặc <strong>Thay / Sửa</strong> ở tuần nào, tháng nào chỉ áp dụng riêng cho đúng tuần đó, tháng đó. Khi tạo tháng mới, hệ thống tự động lấy bộ câu hỏi của tháng trước gần nhất để tiếp tục sử dụng hoặc thay đổi.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="active-month-switcher" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                    Đang xem:
                  </label>
                  <select
                    id="active-month-switcher"
                    aria-label="Chọn đợt thi tháng đang xem"
                    value={getMonthKey(activeMonth)}
                    onChange={(e) => handleSwitchMonth(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-slate-50 text-[#0B2545]"
                  >
                    {availableMonths.map((m) => {
                      const key = getMonthKey(m);
                      const isDef = key === getMonthKey(getCurrentContestMonth());
                      return (
                        <option key={key} value={key}>
                          {formatMonthYearLabel(m)}{' '}
                          {isDef
                            ? '(Đang thi)'
                            : m.inheritedFromMonth
                            ? `(Từ ${formatMonthYearLabel(m.inheritedFromMonth)})`
                            : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">|</span>

                <div className="flex flex-wrap items-center gap-1.5">
                  <label htmlFor="target-month-select" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                    Tháng mới:
                  </label>
                  <select
                    id="target-month-select"
                    aria-label="Chọn tháng mới"
                    value={targetMonth.month}
                    onChange={(e) => setTargetMonth((prev) => ({ ...prev, month: Number(e.target.value) }))}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800"
                  >
                    {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                      <option key={m} value={m}>
                        Tháng {String(m).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Chọn năm mới"
                    value={targetMonth.year}
                    onChange={(e) => setTargetMonth((prev) => ({ ...prev, year: Number(e.target.value) }))}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800"
                  >
                    {[2026, 2027, 2028, 2029, 2030].map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setConfirmNewMonthOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-amber-200 bg-[#0B2545] hover:bg-[#133E87] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Sang tháng mới</span>
                  </button>
                </div>
              </div>
            </div>

            {confirmNewMonthOpen && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="text-amber-950">
                  {newMonthPreview.alreadyExists ? (
                    <>
                      <strong>{formatMonthYearLabel(targetMonth)}</strong> đã có dữ liệu. Xác nhận tạo lại bộ câu hỏi cho{' '}
                      <strong>{formatMonthYearLabel(targetMonth)}</strong> bằng cách lấy từ tháng trước gần nhất (
                      <strong>
                        {newMonthPreview.sourceMonth
                          ? formatMonthYearLabel(newMonthPreview.sourceMonth)
                          : 'bộ câu hỏi mặc định'}
                      </strong>
                      )?
                    </>
                  ) : (
                    <>
                      Xác nhận tạo bộ câu hỏi cho <strong>{formatMonthYearLabel(targetMonth)}</strong>? Hệ thống sẽ lấy toàn bộ bộ câu hỏi của tháng trước gần nhất (
                      <strong>
                        {newMonthPreview.sourceMonth
                          ? formatMonthYearLabel(newMonthPreview.sourceMonth)
                          : 'bộ câu hỏi mặc định'}
                      </strong>
                      ) sang tháng này để bạn sử dụng, sửa hoặc thay thế từng câu cho riêng từng tuần của{' '}
                      <strong>{formatMonthYearLabel(targetMonth)}</strong>.
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmNewMonthOpen(false)}
                    className="px-3 py-1.5 rounded-lg font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmNewMonth}
                    className="px-3 py-1.5 rounded-lg font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
                  >
                    Xác nhận tạo tháng mới
                  </button>
                </div>
              </div>
            )}

            {monthBannerFeedback && (
              <div
                role="status"
                className="bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs rounded-lg p-3 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{monthBannerFeedback}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMonthBannerFeedback('')}
                  aria-label="Đóng thông báo tháng mới"
                  className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Add or Replace Question Form */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-[#0B2545] text-white px-5 py-3.5 border-b-2 border-amber-500 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {replacingTarget ? (
                    <Edit3 className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Plus className="w-4 h-4 text-amber-400" />
                  )}
                  <h3 className="font-bold text-sm uppercase tracking-wider text-amber-100">
                    {replacingTarget
                      ? `Thay Thế / Sửa Câu ${replacingTarget.indexNumber}`
                      : isChoiceLimitReached
                      ? 'Bổ Sung Câu Mới Thay Thế'
                      : 'Thêm Câu Hỏi Mới'}
                  </h3>
                </div>
                <span className="text-xs font-mono text-amber-300">
                  {formatWeekLabel(questionWeekId)} · {choiceQuestionCount}/{MAX_CHOICE_QUESTIONS_PER_WEEK}
                </span>
              </div>

              <form onSubmit={handleAddOrReplaceQuestion} className="p-5 space-y-4">
                {replacingTarget ? (
                  <div className="bg-amber-50 border border-amber-300 text-amber-950 text-xs rounded-lg p-3 space-y-2">
                    <div>
                      Đang chỉnh sửa hoặc thay mới cho <strong>Câu {replacingTarget.indexNumber}</strong> ({formatWeekLabel(questionWeekId)} · {formatMonthYearLabel(activeMonth)}). Thay đổi chỉ áp dụng riêng cho đúng tuần và tháng này.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={clearQuestionFormInputs}
                        className="px-2.5 py-1 rounded-md font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
                      >
                        Xóa trắng để nhập câu mới
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelReplaceQuestion}
                        className="px-2.5 py-1 rounded-md font-semibold bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Hủy thay thế
                      </button>
                    </div>
                  </div>
                ) : isChoiceLimitReached ? (
                  <div className="bg-amber-50 border border-amber-300 text-amber-950 text-xs rounded-lg p-3 space-y-2.5 leading-relaxed">
                    <div>
                      <strong>{formatWeekLabel(questionWeekId)} ({formatMonthYearLabel(activeMonth)})</strong> đã đủ <strong>20/20 câu trắc nghiệm</strong>. Chọn câu chưa phù hợp bên dưới (hoặc bấm nút <strong>Thay / Sửa</strong> bên phải) để bổ sung câu mới thay cho đúng câu đó:
                    </div>
                    <div>
                      <label htmlFor="swap-target-select" className="block font-bold text-amber-950 mb-1">
                        Thay thế cho câu:
                      </label>
                      <select
                        id="swap-target-select"
                        aria-label="Chọn câu cần thay thế bằng câu mới"
                        value={swapTargetId}
                        onChange={(e) => setSwapTargetId(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs font-medium border border-amber-300 rounded-md bg-white text-slate-900"
                      >
                        {choiceQuestionsOnly.map((q, idx) => (
                          <option key={q.id} value={q.id}>
                            Câu {idx + 1}: {q.question.slice(0, 68)}{q.question.length > 68 ? '...' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="bg-blue-50 border border-blue-200 text-blue-900 text-xs rounded-lg p-3 leading-relaxed">
                    <strong>{formatWeekLabel(questionWeekId)} ({formatMonthYearLabel(activeMonth)})</strong> hiện có <strong>{choiceQuestionCount}/{MAX_CHOICE_QUESTIONS_PER_WEEK} câu trắc nghiệm</strong> + <strong>{predictionQuestionCount} câu dự đoán</strong>. Câu hỏi thêm mới sẽ chỉ được lưu vào đúng tuần này của tháng này.
                  </div>
                )}

                {formError && (
                  <div
                    role="alert"
                    className="bg-red-50 border border-red-300 text-red-800 text-xs rounded-lg p-3 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                {formSuccess && (
                  <div
                    role="status"
                    className="bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs rounded-lg p-3 flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{formSuccess}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="new-q-week"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
                  >
                    Áp dụng cho tuần thi
                  </label>
                  <select
                    id="new-q-week"
                    value={questionWeekId}
                    disabled={Boolean(replacingTarget)}
                    onChange={(e) => setQuestionWeekId(e.target.value as WeekId)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 font-medium focus:ring-2 focus:ring-[#133E87] outline-none"
                  >
                    {WEEKS_DATA.map((w) => (
                      <option key={w.id} value={w.id}>
                        Tuần {w.weekNumber}: {w.title.replace(/^Tuần \d+:\s*/, '')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-q-text"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
                  >
                    Nội dung câu hỏi <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    id="new-q-text"
                    rows={3}
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                    placeholder="Nhập nội dung câu hỏi trắc nghiệm..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <div>
                    <label htmlFor="new-q-a" className="block text-xs font-semibold text-slate-700 mb-1">
                      Phương án A <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="new-q-a"
                      type="text"
                      value={optionA}
                      onChange={(e) => setOptionA(e.target.value)}
                      placeholder="Nhập đáp án A"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-q-b" className="block text-xs font-semibold text-slate-700 mb-1">
                      Phương án B <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="new-q-b"
                      type="text"
                      value={optionB}
                      onChange={(e) => setOptionB(e.target.value)}
                      placeholder="Nhập đáp án B"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-q-c" className="block text-xs font-semibold text-slate-700 mb-1">
                      Phương án C <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="new-q-c"
                      type="text"
                      value={optionC}
                      onChange={(e) => setOptionC(e.target.value)}
                      placeholder="Nhập đáp án C"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-q-d" className="block text-xs font-semibold text-slate-700 mb-1">
                      Phương án D <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="new-q-d"
                      type="text"
                      value={optionD}
                      onChange={(e) => setOptionD(e.target.value)}
                      placeholder="Nhập đáp án D"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="new-q-correct"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
                    >
                      Đáp án đúng <span className="text-red-500">*</span>
                    </label>
                    <select
                      id="new-q-correct"
                      value={correctOption}
                      onChange={(e) => setCorrectOption(e.target.value as 'A' | 'B' | 'C' | 'D')}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-bold text-[#0B2545] focus:ring-2 focus:ring-[#133E87] outline-none"
                    >
                      <option value="A">Đáp án A</option>
                      <option value="B">Đáp án B</option>
                      <option value="C">Đáp án C</option>
                      <option value="D">Đáp án D</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="new-q-topic"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
                    >
                      Chủ đề (tùy chọn)
                    </label>
                    <input
                      id="new-q-topic"
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="VD: Truyền thống Lữ đoàn"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="new-q-explanation"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
                  >
                    Giải thích đáp án (tùy chọn)
                  </label>
                  <textarea
                    id="new-q-explanation"
                    rows={2}
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Giải thích hiển thị sau khi thí sinh nộp bài..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 px-4 rounded-xl font-bold text-sm uppercase tracking-wider bg-[#0B2545] hover:bg-[#133E87] text-amber-300 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {replacingTarget ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>
                    {replacingTarget
                      ? `Lưu thay thế Câu ${replacingTarget.indexNumber}`
                      : isChoiceLimitReached
                      ? `Bổ sung câu mới thay cho Câu ${selectedSwapIndex}`
                      : 'Lưu câu hỏi mới'}
                  </span>
                </button>
              </form>
            </div>

            {/* Right Column: Question Bank List */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-base text-[#0B2545]">
                      Ngân hàng câu hỏi — Tuần {questionWeekId.replace('Tuan_', '')}
                    </h3>
                    <span className="text-[11px] font-bold text-[#133E87] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                      {activeBankMeta.inheritedFromMonth
                        ? `Từ ${formatMonthYearLabel(activeBankMeta.inheritedFromMonth)}`
                        : formatMonthYearLabel(activeMonth)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
                    <span>{weekQuestions.length} câu tổng cộng</span>
                    <span aria-hidden="true">·</span>
                    <span>{choiceQuestionCount}/{MAX_CHOICE_QUESTIONS_PER_WEEK} câu trắc nghiệm</span>
                    <span aria-hidden="true">·</span>
                    <span>{predictionQuestionCount} câu dự đoán</span>
                    {customQuestionCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 font-semibold">{customQuestionCount} câu đã thêm/thay</span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetWeekQuestions}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Khôi phục mặc định</span>
                </button>
              </div>

              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
                  {WEEKS_DATA.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setQuestionWeekId(w.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        questionWeekId === w.id
                          ? 'bg-[#0B2545] text-amber-300'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tuần {w.weekNumber}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    aria-label="Tìm kiếm câu hỏi trong tuần"
                    value={questionSearch}
                    onChange={(e) => setQuestionSearch(e.target.value)}
                    placeholder="Tìm nội dung câu hỏi..."
                    className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-[#133E87] outline-none"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-200 max-h-[720px] overflow-y-auto">
                {filteredWeekQuestions.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    Không có câu hỏi nào phù hợp với từ khóa tìm kiếm.
                  </div>
                ) : (
                  filteredWeekQuestions.map((q, index) => {
                    const isCustom = Boolean((q as any).isCustom);
                    const isPrediction = q.type === 'prediction';
                    return (
                      <div key={`${q.id}-${index}`} className="p-4 space-y-2.5 hover:bg-slate-50/70 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono font-bold text-[#0B2545] tabular-nums">
                                Câu {index + 1}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{isPrediction ? 'Câu dự đoán (Tối đa 1 câu)' : 'Trắc nghiệm'}</span>
                              {q.topic && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{q.topic}</span>
                                </>
                              )}
                              {isCustom && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-emerald-700">Câu mới</span>
                                </>
                              )}
                            </div>

                            {isPrediction && editingPrediction ? (
                              <div className="space-y-2 pt-1">
                                <textarea
                                  rows={2}
                                  aria-label="Chỉnh sửa nội dung câu dự đoán"
                                  value={predictionDraftText}
                                  onChange={(e) => setPredictionDraftText(e.target.value)}
                                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={handleSavePredictionQuestion}
                                    className="px-3 py-1.5 rounded-md text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
                                  >
                                    Lưu câu dự đoán
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingPrediction(false)}
                                    className="px-3 py-1.5 rounded-md text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                                  >
                                    Hủy
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <h4 className="text-sm font-semibold text-slate-900 leading-relaxed">
                                {q.question}
                              </h4>
                            )}
                          </div>

                          {isPrediction ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPredictionDraftText(q.question);
                                setEditingPrediction((prev) => !prev);
                              }}
                              aria-label="Chỉnh sửa câu dự đoán"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-[#133E87] bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer shrink-0"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Sửa</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartReplaceQuestion(q, index + 1)}
                                aria-label={`Sửa hoặc thay thế câu hỏi ${index + 1}`}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                                  replacingTarget?.id === q.id
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : 'text-[#133E87] bg-blue-50 hover:bg-blue-100 border-blue-200'
                                }`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Thay / Sửa</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteQuestion(q.id, q.question)}
                                aria-label={`Xóa câu hỏi ${index + 1}`}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        {!isPrediction && q.options && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                            {(['A', 'B', 'C', 'D'] as const).map((key) => {
                              const text = q.options?.[key];
                              if (!text) return null;
                              const isCorrect = q.correctOption === key;
                              return (
                                <div
                                  key={key}
                                  className={`px-2.5 py-1.5 rounded border ${
                                    isCorrect
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                                      : 'bg-slate-50 border-slate-200 text-slate-700'
                                  }`}
                                >
                                  <span className="font-mono font-bold mr-1.5">{key}.</span>
                                  <span>{text}</span>
                                  {isCorrect && <span className="ml-1.5 text-emerald-700 font-bold">(Đúng)</span>}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Result Detail Modal */}
      {selectedResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="result-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="bg-[#0B2545] text-white px-5 py-4 border-b-2 border-amber-500 flex items-center justify-between">
              <div>
                <h3 id="result-detail-title" className="font-bold text-base text-amber-100">
                  Chi tiết bài thi — {selectedResult.fullName}
                </h3>
                <div className="text-xs text-slate-300 mt-0.5">
                  {selectedResult.unit} · {formatWeekLabel(selectedResult.weekId)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResult(null)}
                aria-label="Đóng chi tiết kết quả"
                className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-xs text-slate-500">Điểm số</div>
                  <div className="text-lg font-bold text-[#0B2545] font-mono tabular-nums">
                    {selectedResult.score}/100
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-xs text-slate-500">Đúng trắc nghiệm</div>
                  <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums">
                    {selectedResult.correctCount}/{selectedResult.choiceTotal}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-xs text-slate-500">Thời gian làm</div>
                  <div className="text-lg font-bold text-slate-800 font-mono tabular-nums">
                    {formatSeconds(selectedResult.timeTakenSeconds)}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-xs text-slate-500">Câu dự đoán</div>
                  <div className="text-lg font-bold text-amber-700 font-mono tabular-nums">
                    {selectedResult.predictedCorrectAnswers
                      ? `${selectedResult.predictedCorrectAnswers.toLocaleString('vi-VN')}`
                      : '—'}
                  </div>
                </div>
              </div>

              {selectedResult.reviews && selectedResult.reviews.length > 0 ? (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Chi tiết từng câu trả lời ({selectedResult.reviews.length} câu)
                  </h4>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {selectedResult.reviews.map((rev, i) => (
                      <div key={rev.questionId} className="p-3 text-xs space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            Câu {i + 1}: {rev.question}
                          </span>
                          <span
                            className={`font-bold shrink-0 ${
                              rev.isCorrect ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {rev.type === 'prediction'
                              ? 'Dự đoán'
                              : rev.isCorrect
                              ? 'Đúng'
                              : 'Sai'}
                          </span>
                        </div>
                        <div className="text-slate-600 flex flex-wrap gap-3">
                          <span>
                            Đã chọn: <strong className="font-mono">{rev.userAnswer || 'Chưa chọn'}</strong>
                          </span>
                          {rev.type !== 'prediction' && (
                            <span>
                              Đáp án đúng: <strong className="font-mono text-emerald-700">{rev.correctAnswer}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  Bản ghi này lưu thông tin tổng hợp điểm số, thời gian và dự đoán của thí sinh.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-pw-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden">
            <div className="bg-[#0B2545] text-white px-5 py-3.5 border-b-2 border-amber-500 flex items-center justify-between">
              <h3 id="change-pw-title" className="font-bold text-sm uppercase tracking-wider text-amber-100">
                Đổi mật khẩu quản trị
              </h3>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                aria-label="Đóng hộp thoại đổi mật khẩu"
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="p-5 space-y-4">
              {passwordFeedback && (
                <div
                  className={`text-xs rounded-lg p-3 border ${
                    passwordFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-red-50 border-red-300 text-red-800'
                  }`}
                >
                  {passwordFeedback.text}
                </div>
              )}

              <div>
                <label htmlFor="pw-new" className="block text-xs font-bold text-slate-700 mb-1">
                  Mật khẩu mới
                </label>
                <input
                  id="pw-new"
                  type="password"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Tối thiểu 4 ký tự"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                />
              </div>

              <div>
                <label htmlFor="pw-confirm" className="block text-xs font-bold text-slate-700 mb-1">
                  Xác nhận mật khẩu mới
                </label>
                <input
                  id="pw-confirm"
                  type="password"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#133E87] outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-[#0B2545] hover:bg-[#133E87] text-amber-300 cursor-pointer"
                >
                  Cập nhật mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
