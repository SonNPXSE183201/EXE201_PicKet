import type {
  LearningAiConsent,
  LearningAiRequest,
  LearningAiQueuedJob,
  LearningAiJob,
  LearningActivityDocument,
  LearningActivityEvent,
  CashflowSchedule,
  CashflowScheduleDocument,
  BillingAvailability,
  SubmitLearningAttempt,
  LearningAttemptResult,
  LearningProgressResponse,
  ApiHealth,
  AdminOverview,
  AdminUserActionRequest,
  AdminUserActionResult,
  AccountResponse,
  AccountsResponse,
  BudgetResponse,
  BudgetsResponse,
  BillResponse,
  BillsResponse,
  CategoriesResponse,
  CategoryResponse,
  CompleteOnboardingRequest,
  CompleteOnboardingResult,
  CreateAccountRequest,
  CreateBudgetRequest,
  CloseBudgetMonthRequest,
  CreateBillRequest,
  CreateKeepsakeRequest,
  CreateCategoryRequest,
  CreateRefundRequest,
  CreateSubscriptionRequest,
  CreateReceiptRecordRequest,
  CreateTransactionRequest,
  CreateTransferRequest,
  CreateOcrFallbackJobRequest,
  CurrentProfileResponse,
  DeleteAccountResult,
  FinanceSnapshotEnvelope,
  FinanceExportEnvelope,
  FinanceImportSummary,
  KeepsakeResponse,
  KeepsakesResponse,
  Entitlements,
  FindDuplicateReceiptRequest,
  OcrFallbackJobResponse,
  OcrFallbackJobsResponse,
  PlayPurchaseVerification,
  PlanningActionResponse,
  PlanningResponse,
  BudgetMethod,
  ReceiptRecordResponse,
  ReceiptRecordsResponse,
  ReconcileWalletRequest,
  ReconcileWalletResponse,
  RestoreFinanceRequest,
  RestoreFinanceResult,
  DuplicateReceiptsResponse,
  PreferencesPatch,
  ProfilePatch,
  SaveFinanceSnapshotRequest,
  SaveFinanceSnapshotResult,
  SetTransactionSplitsRequest,
  SetTransactionSplitsResponse,
  SubscriptionResponse,
  SubscriptionsResponse,
  TransactionResponse,
  TransferBudgetLimitRequest,
  TransactionSplitsResponse,
  TransactionsResponse,
  UpdateResult,
  UpdateAccountRequest,
  UpdateBudgetRequest,
  UpdateBillRequest,
  UpdateKeepsakeRequest,
  UpdateCategoryRequest,
  UpdateReceiptRecordRequest,
  UpdateSubscriptionRequest,
  UpdateTransactionRequest,
  VerifyPlayPurchaseRequest,
} from "@picket/domain";

export interface PicketApiClientOptions {
  fetch?: typeof globalThis.fetch;
  requestTimeoutMs?: number;
}

type PicketRequestInit = RequestInit & { timeoutMs?: number };

export type SignupVerification={email:boolean;sms:boolean;smsProvider:'firebase'};
export type AdminVerificationSettings={settings:{emailEnabled:boolean;smsEnabled:boolean;smsProvider:'firebase';smsDailyLimit:number;revision:number;updatedAt:string};history:{before:Record<string,unknown>;after:Record<string,unknown>;reason:string;createdAt:string}[];usage?:SmsOtpUsage;historyTotal?:number;historyPage?:number;historyPageSize?:number};
/** Today's SMS OTP requests (Vietnam day). `counted` is what the daily limit compares against; requested/verified/blocked come from the event log. */
export type SmsOtpUsage={day:string;limit:number;counted:number;requested:number;verified:number;quotaReached:number;rateLimited:number;phoneTaken:number;smsDisabled:number};
/** `allowed`: this caller (signed in, on an access plan) may see the forecast; `scenario`: their plan has the purchase scenario. Older API builds omit `allowed`/`signedIn`. */
export type ForecastSettings={enabled:boolean;minHistoryDays:number;lookbackMonths:number;signedIn?:boolean;allowed?:boolean;scenario:boolean;revision:number};
export type AdminAiSettings={settings:{provider:'gemini';model:string;hasKey:boolean;keyHint:string|null;rotatedAt:string|null;revision:number;updatedAt:string};/** Gemini models the stored key can call now, with Google's paid price per 1M tokens (USD) when published. */models:{id:string;displayName:string;inputPerMillion?:number;outputPerMillion?:number;priceNote?:string}[];modelsError?:'unavailable';history:{before:Record<string,unknown>;after:Record<string,unknown>;reason:string;createdAt:string}[];historyTotal?:number;historyPage?:number;historyPageSize?:number};
/** Gemini cost tab: tokens PicKet recorded, priced with Google's current list (USD estimate). */
export type AdminAiUsageDay={day:string;scans:number;failed:number;inputTokens:number;outputTokens:number;costUsd:number;learningRequests:number;requests:number;errors:number};
export type AdminAiUsage={from:string;to:string;days:number;currency:'USD';pricingUrl:string;pricesAvailable:boolean;unpricedModels?:string[];
budget:{monthlyUsd:number|null;usedPercent:number|null};
/** Google-side monthly spend cap (AI Studio › Spend, entered by hand) against the real month-to-date cost Cloud Billing reported (budget Pub/Sub, via admin-worker). */
spendCap:{capVnd:number|null;google:{intervalStart:string;costAmount:number;currency:string;reportedAt:string}|null;usedPercent:number|null};
month:{start:string;requests:number;costUsd:number;projectedUsd:number;scans:number;inputTokens:number;outputTokens:number;learningRequests:number};
period:{costUsd:number;scans:number;failed:number;inputTokens:number;outputTokens:number;learningRequests:number;requests:number;errors:number;syncedRequests:number;avgCostPerScanUsd:number|null};
daily:AdminAiUsageDay[];
models:{model:string;scans:number;requests:number;inputTokens:number;outputTokens:number;costUsd:number;inputPerMillion?:number;outputPerMillion?:number}[]};
export type AdminForecastSettings={settings:{enabled:boolean;minHistoryDays:number;lookbackMonths:number;scenarioPlans:('free'|'plus'|'pro')[];accessPlans?:('free'|'plus'|'pro')[];revision:number;updatedAt:string};history:{before:Record<string,unknown>;after:Record<string,unknown>;reason:string;createdAt:string}[]};
/** Database backups run by the admin worker; hours are Vietnam time. */
export type BackupSettingsValue={enabled:boolean;hour:number;keepLocal:number;offsiteEnabled:boolean;keepOffsite:number};
export type BackupRun={id:string;trigger:'schedule'|'manual';status:'queued'|'running'|'ok'|'failed';requestedBy:string|null;requestedAt:string;finishedAt:string|null;filename:string|null;bytes:number|null;sha256:string|null;tables:number|null;offsite:'skipped'|'ok'|'failed'|'pruned';message:string|null};
export type AdminBackups={settings:BackupSettingsValue&{revision:number;updatedAt:string};nextRunAt:string|null;lastSuccessAt:string|null;history:{before:Record<string,unknown>;after:Record<string,unknown>;reason:string;createdAt:string}[];runs:BackupRun[]};
/** Landing APK release as recorded by the admin worker (hash/version are never browser-supplied). */
export type LandingApkReleaseStatus='uploaded'|'verifying'|'verified'|'publishing'|'rejected'|'published'|'superseded';
export type LandingApkRelease={id:string;version:string|null;versionCode:number|null;filename:string|null;sha256:string|null;bytes:number|null;minSdk:number|null;declaredBytes:number;partCount?:number|null;notes:string;status:LandingApkReleaseStatus;pendingAction:'verify'|'publish'|null;isRollback:boolean;rejectReason:string|null;publishError:string|null;createdBy:string|null;createdAt:string;verifiedAt:string|null;publishedAt:string|null};
export type LandingApkUpload={id:string;partBytes:number;parts:{index:number;uploadUrl:string}[]};
export type LandingApkReleasePage={total:number;page:number;pageSize:number;current:LandingApkRelease|null;rows:LandingApkRelease[]};
export type TransactionListOptions = {
  limit?: number;
  offset?: number;
  /** Inclusive bounds on occurredAt: ISO-8601 instants with Z or an offset. */
  from?: string;
  to?: string;
  kind?: "expense" | "income" | "transfer" | "refund";
  /** Source wallet id. */
  wallet?: string;
  category?: string;
  ids?: readonly string[];
  /** Ask for the total number of matching rows. */
  count?: boolean;
  signal?: AbortSignal;
};

export type ReceiptAiItem = { name: string; quantity: number | null; unitPrice: number | null; lineTotal: number | null };
export type ReceiptAiResponse = {
  result: {
    documentType: "receipt" | "vat_invoice" | "ecommerce_order" | "other";
    isPurchaseDocument: boolean;
    merchant: string | null;
    date: string | null;
    currency: string;
    items: ReceiptAiItem[];
    subtotal: number | null;
    discount: number | null;
    tax: number | null;
    fee: number | null;
    total: number | null;
    unreadable: string | null;
    model: string;
  };
  quota: { limit: number; used: number; remaining: number };
  counted: boolean;
};

export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export class PicketApiClient {
  private readonly fetcher: typeof globalThis.fetch;
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;

  constructor(baseUrl: string, options: PicketApiClientOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.requestTimeoutMs = options.requestTimeoutMs ?? 12_000;
    if (!Number.isSafeInteger(this.requestTimeoutMs) || this.requestTimeoutMs < 1) {
      throw new ApiError("Invalid request timeout", 400);
    }
  }

  health(signal?: AbortSignal): Promise<ApiHealth> {
    return this.request<ApiHealth>("/health", { signal });
  }
  cashflowLedger(token:string,signal?:AbortSignal):Promise<unknown>{
    return this.request("/v1/cashflow-ledger",{headers:this.authHeaders(token),signal});
  }

  learningActivity(token:string,signal?:AbortSignal):Promise<LearningActivityDocument>{
    return this.request("/v1/learning/activity",{headers:this.authHeaders(token),signal});
  }
  syncLearningActivity(token:string,events:LearningActivityEvent[],signal?:AbortSignal):Promise<LearningActivityDocument>{
    return this.request("/v1/learning/activity",{method:"PUT",headers:this.jsonAuthHeaders(token),body:JSON.stringify({events}),signal});
  }

  learningAiConsent(token:string,signal?:AbortSignal):Promise<LearningAiConsent>{
    return this.request("/v1/learning-ai/consent",{headers:this.authHeaders(token),signal});
  }
  setLearningAiConsent(token:string,accepted:boolean,signal?:AbortSignal):Promise<LearningAiConsent>{
    return this.request("/v1/learning-ai/consent",{method:"PUT",headers:this.jsonAuthHeaders(token),body:JSON.stringify({accepted}),signal});
  }
  enqueueLearningAi(token:string,request:LearningAiRequest,key:string,signal?:AbortSignal):Promise<LearningAiQueuedJob>{
    return this.request("/v1/learning-ai/jobs",{method:"POST",headers:{...this.jsonAuthHeaders(token),"idempotency-key":key},body:JSON.stringify(request),signal});
  }
  learningAiJob(token:string,id:string,signal?:AbortSignal):Promise<LearningAiJob>{
    return this.request(`/v1/learning-ai/jobs/${encodeURIComponent(id)}`,{headers:this.authHeaders(token),signal});
  }
  deleteLearningAiHistory(token:string,signal?:AbortSignal):Promise<void>{
    return this.request("/v1/learning-ai/jobs",{method:"DELETE",headers:this.authHeaders(token),signal});
  }

  currentEntitlements(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<Entitlements> {
    return this.request<Entitlements>("/v1/entitlements", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  verifyPlayPurchase(
    accessToken: string,
    request: VerifyPlayPurchaseRequest,
    signal?: AbortSignal,
  ): Promise<PlayPurchaseVerification> {
    return this.request<PlayPurchaseVerification>(
      "/v1/billing/google-play/verify",
      {
        method: "POST",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
        timeoutMs: 40_000,
      },
    );
  }

  adminOverview(
    accessToken: string,
    page = 0,
    signal?: AbortSignal,
  ): Promise<AdminOverview> {
    if (!Number.isSafeInteger(page) || page < 0 || page > 100_000) {
      throw new ApiError("Invalid admin page", 400);
    }
    return this.request<AdminOverview>(`/v1/admin/overview?page=${page}`, {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  adminUserAction(
    accessToken: string,
    targetUser: string,
    request: AdminUserActionRequest,
    signal?: AbortSignal,
  ): Promise<AdminUserActionResult> {
    return this.request<AdminUserActionResult>(
      `/v1/admin/users/${encodeURIComponent(targetUser)}/actions`,
      {
        method: "POST",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  currentProfile(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<CurrentProfileResponse> {
    return this.request<CurrentProfileResponse>("/v1/me", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  exportFinance(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<FinanceExportEnvelope> {
    return this.request<FinanceExportEnvelope>("/v1/export", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  deleteAccount(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<DeleteAccountResult> {
    return this.request<DeleteAccountResult>("/v1/account", {
      method: "DELETE",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify({ confirmation: "DELETE" }),
      signal,
      timeoutMs: 35_000,
    });
  }

  validateFinanceImport(
    accessToken: string,
    exported: FinanceExportEnvelope,
    signal?: AbortSignal,
  ): Promise<FinanceImportSummary> {
    return this.request<FinanceImportSummary>("/v1/import", {
      method: "POST",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(exported),
      signal,
    });
  }

  restoreFinance(
    accessToken: string,
    request: RestoreFinanceRequest,
    signal?: AbortSignal,
  ): Promise<RestoreFinanceResult> {
    return this.request<RestoreFinanceResult>("/v1/import", {
      method: "PUT",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
      timeoutMs: 35_000,
    });
  }

  completeOnboarding(
    accessToken: string,
    request: CompleteOnboardingRequest,
    signal?: AbortSignal,
  ): Promise<CompleteOnboardingResult> {
    return this.request<CompleteOnboardingResult>("/v1/onboarding", {
      method: "POST",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
    });
  }

  updateProfile(
    accessToken: string,
    patch: ProfilePatch,
    signal?: AbortSignal,
  ): Promise<UpdateResult> {
    return this.request<UpdateResult>("/v1/profile", {
      method: "PATCH",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(patch),
      signal,
    });
  }

  updatePreferences(
    accessToken: string,
    patch: PreferencesPatch,
    signal?: AbortSignal,
  ): Promise<UpdateResult> {
    return this.request<UpdateResult>("/v1/preferences", {
      method: "PATCH",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(patch),
      signal,
    });
  }

  learningProgress(accessToken: string, signal?: AbortSignal): Promise<LearningProgressResponse> {
    return this.request<LearningProgressResponse>("/v1/learning-progress", {
      headers: this.authHeaders(accessToken), signal,
    });
  }
  cashflowSettlements(accessToken:string,signal?:AbortSignal):Promise<unknown>{
    return this.request('/v1/cashflow-settlements',{headers:this.authHeaders(accessToken),signal});
  }
  saveCashflowSettlements(accessToken:string,expectedRevision:number,links:unknown[],key:string,signal?:AbortSignal):Promise<unknown>{
    return this.request('/v1/cashflow-settlements',{method:'PUT',headers:{...this.jsonAuthHeaders(accessToken),'idempotency-key':key},body:JSON.stringify({expectedRevision,links}),signal});
  }
  cashflowSchedules(accessToken:string,signal?:AbortSignal):Promise<CashflowScheduleDocument>{
    return this.request('/v1/cashflow-schedules',{headers:this.authHeaders(accessToken),signal});
  }
  saveCashflowSchedule(accessToken:string,expectedRevision:number,schedule:CashflowSchedule,key:string,signal?:AbortSignal):Promise<CashflowScheduleDocument>{
    return this.request(`/v1/cashflow-schedules/${encodeURIComponent(schedule.id)}`,{
      method:'PUT',headers:{...this.jsonAuthHeaders(accessToken),'idempotency-key':key},
      body:JSON.stringify({expectedRevision,schedule}),signal,
    });
  }
  removeCashflowSchedule(accessToken:string,expectedRevision:number,id:string,key:string,signal?:AbortSignal):Promise<CashflowScheduleDocument>{
    return this.request(`/v1/cashflow-schedules/${encodeURIComponent(id)}`,{
      method:'DELETE',headers:{...this.jsonAuthHeaders(accessToken),'idempotency-key':key},
      body:JSON.stringify({expectedRevision}),signal,
    });
  }

  billingAvailability(accessToken:string,signal?:AbortSignal):Promise<BillingAvailability> {
    return this.request<BillingAvailability>("/v1/billing/availability",{headers:this.authHeaders(accessToken),signal});
  }

  submitLearningAttempt(accessToken: string, request: SubmitLearningAttempt, idempotencyKey: string, signal?: AbortSignal): Promise<LearningAttemptResult> {
    if (!idempotencyKey.trim()) throw new ApiError("Missing idempotency key",400);
    return this.request<LearningAttemptResult>("/v1/lesson-attempts", {
      method:"POST", headers:{...this.jsonAuthHeaders(accessToken),"Idempotency-Key":idempotencyKey},
      body:JSON.stringify(request),signal,
    });
  }

  /** Current balance per live wallet id, summed by the database. */
  accountBalances(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<{ balances: Record<string, number> }> {
    return this.request("/v1/accounts/balances", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  listAccounts(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<AccountsResponse> {
    return this.request<AccountsResponse>("/v1/accounts", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  createAccount(
    accessToken: string,
    request: CreateAccountRequest,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<AccountResponse> {
    if (!idempotencyKey.trim()) throw new ApiError("Missing idempotency key", 400);
    return this.request<AccountResponse>("/v1/accounts", {
      method: "POST",
      headers: { ...this.jsonAuthHeaders(accessToken), "idempotency-key": idempotencyKey },
      body: JSON.stringify(request),
      signal,
    });
  }

  updateAccount(
    accessToken: string,
    accountId: string,
    request: UpdateAccountRequest,
    signal?: AbortSignal,
  ): Promise<AccountResponse> {
    return this.request<AccountResponse>(
      `/v1/accounts/${encodeURIComponent(accountId)}`,
      {
        method: "PATCH",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  archiveAccount(
    accessToken: string,
    accountId: string,
    expectedVersion: number,
    signal?: AbortSignal,
  ): Promise<AccountResponse> {
    const query = new URLSearchParams({
      expectedVersion: String(expectedVersion),
    });
    return this.request<AccountResponse>(
      `/v1/accounts/${encodeURIComponent(accountId)}?${query}`,
      {
        method: "DELETE",
        headers: this.authHeaders(accessToken),
        signal,
      },
    );
  }

  listBudgets(accessToken: string, signal?: AbortSignal): Promise<BudgetsResponse> {
    return this.request<BudgetsResponse>("/v1/budgets", { headers: this.authHeaders(accessToken), signal });
  }

  createBudget(accessToken: string, request: CreateBudgetRequest, idempotencyKey: string, signal?: AbortSignal): Promise<BudgetResponse> {
    if (!idempotencyKey.trim()) throw new ApiError("Missing idempotency key", 400);
    return this.request<BudgetResponse>("/v1/budgets", { method: "POST", headers: { ...this.jsonAuthHeaders(accessToken), "idempotency-key": idempotencyKey }, body: JSON.stringify(request), signal });
  }

  updateBudget(accessToken: string, id: string, request: UpdateBudgetRequest, signal?: AbortSignal): Promise<BudgetResponse> {
    return this.request<BudgetResponse>(`/v1/budgets/${encodeURIComponent(id)}`, { method: "PATCH", headers: this.jsonAuthHeaders(accessToken), body: JSON.stringify(request), signal });
  }

  archiveBudget(accessToken: string, id: string, expectedVersion: number, signal?: AbortSignal): Promise<BudgetResponse> {
    return this.request<BudgetResponse>(`/v1/budgets/${encodeURIComponent(id)}?${new URLSearchParams({ expectedVersion: String(expectedVersion) })}`, { method: "DELETE", headers: this.authHeaders(accessToken), signal });
  }

  listBills(accessToken: string, signal?: AbortSignal): Promise<BillsResponse> {
    return this.request<BillsResponse>("/v1/bills", { headers: this.authHeaders(accessToken), signal });
  }

  createBill(accessToken: string, request: CreateBillRequest, idempotencyKey: string, signal?: AbortSignal): Promise<BillResponse> {
    if (!idempotencyKey.trim()) throw new ApiError("Missing idempotency key", 400);
    return this.request<BillResponse>("/v1/bills", { method: "POST", headers: { ...this.jsonAuthHeaders(accessToken), "idempotency-key": idempotencyKey }, body: JSON.stringify(request), signal });
  }

  updateBill(accessToken: string, id: string, request: UpdateBillRequest, signal?: AbortSignal): Promise<BillResponse> {
    return this.request<BillResponse>(`/v1/bills/${encodeURIComponent(id)}`, { method: "PATCH", headers: this.jsonAuthHeaders(accessToken), body: JSON.stringify(request), signal });
  }

  archiveBill(accessToken: string, id: string, expectedVersion: number, signal?: AbortSignal): Promise<BillResponse> {
    return this.request<BillResponse>(`/v1/bills/${encodeURIComponent(id)}?${new URLSearchParams({ expectedVersion: String(expectedVersion) })}`, { method: "DELETE", headers: this.authHeaders(accessToken), signal });
  }

  listSubscriptions(accessToken: string, signal?: AbortSignal): Promise<SubscriptionsResponse> {
    return this.request<SubscriptionsResponse>("/v1/subscriptions", { headers: this.authHeaders(accessToken), signal });
  }
  createSubscription(accessToken: string, request: CreateSubscriptionRequest, idempotencyKey: string, signal?: AbortSignal): Promise<SubscriptionResponse> {
    if (!idempotencyKey.trim()) throw new ApiError("Missing idempotency key", 400);
    return this.request<SubscriptionResponse>("/v1/subscriptions", { method: "POST", headers: { ...this.jsonAuthHeaders(accessToken), "idempotency-key": idempotencyKey }, body: JSON.stringify(request), signal });
  }
  updateSubscription(accessToken: string, id: string, request: UpdateSubscriptionRequest, signal?: AbortSignal): Promise<SubscriptionResponse> {
    return this.request<SubscriptionResponse>(`/v1/subscriptions/${encodeURIComponent(id)}`, { method: "PATCH", headers: this.jsonAuthHeaders(accessToken), body: JSON.stringify(request), signal });
  }
  archiveSubscription(accessToken: string, id: string, expectedVersion: number, signal?: AbortSignal): Promise<SubscriptionResponse> {
    return this.request<SubscriptionResponse>(`/v1/subscriptions/${encodeURIComponent(id)}?${new URLSearchParams({ expectedVersion: String(expectedVersion) })}`, { method: "DELETE", headers: this.authHeaders(accessToken), signal });
  }

  listKeepsakes(accessToken: string, signal?: AbortSignal): Promise<KeepsakesResponse> {
    return this.request<KeepsakesResponse>("/v1/keepsakes", { headers: this.authHeaders(accessToken), signal });
  }
  createKeepsake(accessToken: string, request: CreateKeepsakeRequest, signal?: AbortSignal): Promise<KeepsakeResponse> {
    return this.request<KeepsakeResponse>("/v1/keepsakes", { method: "POST", headers: this.jsonAuthHeaders(accessToken), body: JSON.stringify(request), signal });
  }
  updateKeepsake(accessToken: string, id: string, request: UpdateKeepsakeRequest, signal?: AbortSignal): Promise<KeepsakeResponse> {
    return this.request<KeepsakeResponse>(`/v1/keepsakes/${encodeURIComponent(id)}`, { method: "PATCH", headers: this.jsonAuthHeaders(accessToken), body: JSON.stringify(request), signal });
  }
  archiveKeepsake(accessToken: string, id: string, expectedVersion: number, signal?: AbortSignal): Promise<KeepsakeResponse> {
    return this.request<KeepsakeResponse>(`/v1/keepsakes/${encodeURIComponent(id)}?${new URLSearchParams({ expectedVersion: String(expectedVersion) })}`, { method: "DELETE", headers: this.authHeaders(accessToken), signal });
  }

  getPlanning(accessToken: string, month: string, signal?: AbortSignal): Promise<PlanningResponse> {
    return this.request<PlanningResponse>(`/v1/planning?${new URLSearchParams({ month })}`, { headers:this.authHeaders(accessToken), signal });
  }
  setBudgetMethod(accessToken: string, method: BudgetMethod, signal?: AbortSignal): Promise<PlanningResponse> {
    return this.request<PlanningResponse>("/v1/planning", { method:"PATCH", headers:this.jsonAuthHeaders(accessToken), body:JSON.stringify({ method }), signal });
  }
  transferBudgetLimit(accessToken: string, request: TransferBudgetLimitRequest, signal?: AbortSignal): Promise<PlanningActionResponse> {
    return this.request<PlanningActionResponse>("/v1/planning/transfer", { method:"POST", headers:this.jsonAuthHeaders(accessToken), body:JSON.stringify(request), signal });
  }
  closeBudgetMonth(accessToken: string, request: CloseBudgetMonthRequest, signal?: AbortSignal): Promise<PlanningActionResponse> {
    return this.request<PlanningActionResponse>("/v1/planning/close", { method:"POST", headers:this.jsonAuthHeaders(accessToken), body:JSON.stringify(request), signal });
  }
  reconcileWallet(accessToken: string, request: ReconcileWalletRequest, signal?: AbortSignal): Promise<ReconcileWalletResponse> {
    return this.request<ReconcileWalletResponse>("/v1/reconciliations", { method:"POST", headers:this.jsonAuthHeaders(accessToken), body:JSON.stringify(request), signal });
  }

  listCategories(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<CategoriesResponse> {
    return this.request<CategoriesResponse>("/v1/categories", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  createCategory(
    accessToken: string,
    request: CreateCategoryRequest,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<CategoryResponse> {
    if (!idempotencyKey.trim()) throw new ApiError("Missing idempotency key", 400);
    return this.request<CategoryResponse>("/v1/categories", {
      method: "POST",
      headers: { ...this.jsonAuthHeaders(accessToken), "idempotency-key": idempotencyKey },
      body: JSON.stringify(request),
      signal,
    });
  }

  updateCategory(
    accessToken: string,
    categoryId: string,
    request: UpdateCategoryRequest,
    signal?: AbortSignal,
  ): Promise<CategoryResponse> {
    return this.request<CategoryResponse>(
      `/v1/categories/${encodeURIComponent(categoryId)}`,
      {
        method: "PATCH",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  archiveCategory(
    accessToken: string,
    categoryId: string,
    expectedVersion: number,
    signal?: AbortSignal,
  ): Promise<CategoryResponse> {
    const query = new URLSearchParams({
      expectedVersion: String(expectedVersion),
    });
    return this.request<CategoryResponse>(
      `/v1/categories/${encodeURIComponent(categoryId)}?${query}`,
      {
        method: "DELETE",
        headers: this.authHeaders(accessToken),
        signal,
      },
    );
  }

  listTransactions(
    accessToken: string,
    options: TransactionListOptions = {},
  ): Promise<TransactionsResponse> {
    const query = new URLSearchParams();
    if (options.limit !== undefined) {
      query.set("limit", String(options.limit));
    }
    if (options.offset !== undefined) {
      query.set("offset", String(options.offset));
    }
    // Filters are applied by the API; older API builds ignore them, so callers
    // that rely on them also filter the rows they get back.
    if (options.from) query.set("from", options.from);
    if (options.to) query.set("to", options.to);
    if (options.kind) query.set("kind", options.kind);
    if (options.wallet) query.set("wallet", options.wallet);
    if (options.category) query.set("category", options.category);
    if (options.ids?.length) query.set("ids", options.ids.join(","));
    if (options.count) query.set("count", "exact");
    const suffix = query.size > 0 ? `?${query}` : "";
    return this.request<TransactionsResponse>(`/v1/transactions${suffix}`, {
      headers: this.authHeaders(accessToken),
      signal: options.signal,
    });
  }

  resolveTransactionAttempt(accessToken: string, idempotencyKey: string, signal?: AbortSignal): Promise<{ status: "abandoned" } | { status: "committed"; transaction: TransactionResponse["transaction"] }> {
    if (idempotencyKey.length < 8 || idempotencyKey.length > 128) throw new ApiError("Invalid transaction attempt key",400);
    return this.request("/v1/transaction-attempts/resolve", {
      method: "POST", headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify({idempotencyKey}), signal,
    });
  }

  createTransaction(
    accessToken: string,
    request: CreateTransactionRequest,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<TransactionResponse> {
    if (!idempotencyKey.trim()) {
      throw new ApiError("Missing idempotency key", 400);
    }
    return this.request<TransactionResponse>("/v1/transactions", {
      method: "POST",
      headers: {
        ...this.jsonAuthHeaders(accessToken),
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify(request),
      signal,
    });
  }

  updateTransaction(
    accessToken: string,
    transactionId: string,
    request: UpdateTransactionRequest,
    signal?: AbortSignal,
  ): Promise<TransactionResponse> {
    return this.request<TransactionResponse>(
      `/v1/transactions/${encodeURIComponent(transactionId)}`,
      {
        method: "PATCH",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  archiveTransaction(
    accessToken: string,
    transactionId: string,
    expectedVersion: number,
    signal?: AbortSignal,
  ): Promise<TransactionResponse> {
    const query = new URLSearchParams({
      expectedVersion: String(expectedVersion),
    });
    return this.request<TransactionResponse>(
      `/v1/transactions/${encodeURIComponent(transactionId)}?${query}`,
      {
        method: "DELETE",
        headers: this.authHeaders(accessToken),
        signal,
      },
    );
  }

  createTransfer(
    accessToken: string,
    request: CreateTransferRequest,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<TransactionResponse> {
    if (!idempotencyKey.trim()) {
      throw new ApiError("Missing idempotency key", 400);
    }
    return this.request<TransactionResponse>("/v1/transfers", {
      method: "POST",
      headers: {
        ...this.jsonAuthHeaders(accessToken),
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify(request),
      signal,
    });
  }

  createRefund(
    accessToken: string,
    transactionId: string,
    request: CreateRefundRequest,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<TransactionResponse> {
    if (!idempotencyKey.trim()) {
      throw new ApiError("Missing idempotency key", 400);
    }
    return this.request<TransactionResponse>(
      `/v1/transactions/${encodeURIComponent(transactionId)}/refunds`,
      {
        method: "POST",
        headers: {
          ...this.jsonAuthHeaders(accessToken),
          "idempotency-key": idempotencyKey,
        },
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  listTransactionSplits(
    accessToken: string,
    transactionId: string,
    signal?: AbortSignal,
  ): Promise<TransactionSplitsResponse> {
    return this.request<TransactionSplitsResponse>(
      `/v1/transactions/${encodeURIComponent(transactionId)}/splits`,
      { headers: this.authHeaders(accessToken), signal },
    );
  }

  listTransactionSplitsByIds(
    accessToken: string,
    transactionIds: string[],
    signal?: AbortSignal,
  ): Promise<TransactionSplitsResponse> {
    if (transactionIds.length < 1 || transactionIds.length > 25) {
      throw new ApiError("Expected 1 to 25 transaction IDs", 400);
    }
    return this.request<TransactionSplitsResponse>(
      `/v1/transaction-splits?${new URLSearchParams({ ids: transactionIds.join(",") })}`,
      { headers: this.authHeaders(accessToken), signal },
    );
  }

  setTransactionSplits(
    accessToken: string,
    transactionId: string,
    request: SetTransactionSplitsRequest,
    signal?: AbortSignal,
  ): Promise<SetTransactionSplitsResponse> {
    return this.request<SetTransactionSplitsResponse>(
      `/v1/transactions/${encodeURIComponent(transactionId)}/splits`,
      {
        method: "PUT",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  listOcrFallbackJobs(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<OcrFallbackJobsResponse> {
    return this.request<OcrFallbackJobsResponse>("/v1/ocr/jobs", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  getOcrFallbackJob(
    accessToken: string,
    jobId: string,
    signal?: AbortSignal,
  ): Promise<OcrFallbackJobResponse> {
    return this.request<OcrFallbackJobResponse>(
      `/v1/ocr/jobs/${encodeURIComponent(jobId)}`,
      { headers: this.authHeaders(accessToken), signal },
    );
  }

  createOcrFallbackJob(
    accessToken: string,
    request: CreateOcrFallbackJobRequest,
    signal?: AbortSignal,
  ): Promise<OcrFallbackJobResponse> {
    return this.request<OcrFallbackJobResponse>("/v1/ocr/jobs", {
      method: "POST",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
    });
  }

  /** Reads a receipt image with Gemini; counts one scan of the monthly allowance when it is a purchase document. */
  readReceiptWithAi(
    accessToken: string,
    request: { idempotencyKey: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; imageBase64: string },
    signal?: AbortSignal,
  ): Promise<ReceiptAiResponse> {
    return this.request<ReceiptAiResponse>("/v1/ocr/receipt", {
      method: "POST",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
      timeoutMs: 30_000,
    });
  }

  listReceipts(
    accessToken: string,
    signal?: AbortSignal,
    options: { transactionId?: string } = {},
  ): Promise<ReceiptRecordsResponse> {
    const query = options.transactionId
      ? `?transactionId=${encodeURIComponent(options.transactionId)}`
      : "";
    return this.request<ReceiptRecordsResponse>(`/v1/receipts${query}`, {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  /** The receipt linked to one transaction (not limited to the newest 50). */
  async findReceiptByTransaction(
    accessToken: string,
    transactionId: string,
    signal?: AbortSignal,
  ): Promise<ReceiptRecordsResponse["receipts"][number] | null> {
    const { receipts } = await this.listReceipts(accessToken, signal, { transactionId });
    return receipts.find((receipt) => receipt.transactionId === transactionId) ?? null;
  }

  getReceipt(
    accessToken: string,
    receiptId: string,
    signal?: AbortSignal,
  ): Promise<ReceiptRecordResponse> {
    return this.request<ReceiptRecordResponse>(
      `/v1/receipts/${encodeURIComponent(receiptId)}`,
      { headers: this.authHeaders(accessToken), signal },
    );
  }

  createReceipt(
    accessToken: string,
    request: CreateReceiptRecordRequest,
    signal?: AbortSignal,
  ): Promise<ReceiptRecordResponse> {
    return this.request<ReceiptRecordResponse>("/v1/receipts", {
      method: "POST",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
    });
  }

  updateReceipt(
    accessToken: string,
    receiptId: string,
    request: UpdateReceiptRecordRequest,
    signal?: AbortSignal,
  ): Promise<ReceiptRecordResponse> {
    return this.request<ReceiptRecordResponse>(
      `/v1/receipts/${encodeURIComponent(receiptId)}`,
      {
        method: "PUT",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  findDuplicateReceipts(
    accessToken: string,
    request: FindDuplicateReceiptRequest,
    signal?: AbortSignal,
  ): Promise<DuplicateReceiptsResponse> {
    return this.request<DuplicateReceiptsResponse>(
      "/v1/receipts/duplicates",
      {
        method: "POST",
        headers: this.jsonAuthHeaders(accessToken),
        body: JSON.stringify(request),
        signal,
      },
    );
  }

  loadFinanceSnapshot(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<FinanceSnapshotEnvelope> {
    return this.request<FinanceSnapshotEnvelope>("/v1/finance/snapshot", {
      headers: this.authHeaders(accessToken),
      signal,
    });
  }

  saveFinanceSnapshot(
    accessToken: string,
    request: SaveFinanceSnapshotRequest,
    signal?: AbortSignal,
  ): Promise<SaveFinanceSnapshotResult> {
    return this.request<SaveFinanceSnapshotResult>("/v1/finance/snapshot", {
      method: "PUT",
      headers: this.jsonAuthHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
    });
  }

  accountAccess(accessToken: string): Promise<{staff: boolean; role: string | null; mobileAllowed: boolean; mfaVerified: boolean; permissions: string[]}> {
    return this.request('/v1/account/access', {headers: this.authHeaders(accessToken)});
  }

  paymentCustomer(accessToken:string,id?:string):Promise<import('@picket/domain').PaymentCustomer> {
    return this.request(`/v1/billing/payos/${id?`order?id=${encodeURIComponent(id)}`:'orders'}`,{headers:this.authHeaders(accessToken)});
  }
  paymentCheckout(accessToken:string,sku:string,key:string,code?:string,client?:'app'):Promise<import('@picket/domain').PaymentCustomer> {
    return this.request('/v1/billing/payos/orders',{method:'POST',headers:{...this.jsonAuthHeaders(accessToken),'idempotency-key':key},body:JSON.stringify({sku,...(code?{code}:{}),...(client?{client}:{})})});
  }
  paymentAction(accessToken:string,id:string,action:'refresh'|'cancel'):Promise<import('@picket/domain').PaymentCustomer> {
    return this.request(`/v1/billing/payos/order?id=${encodeURIComponent(id)}`,{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({action})});
  }
  adminPayments<T=Record<string,unknown>>(accessToken:string,filters:Record<string,string>={}):Promise<T> {
    return this.request(`/v1/admin/payments?${new URLSearchParams(filters)}`,{headers:this.authHeaders(accessToken)});
  }
  adminRevenue<T=Record<string,unknown>>(accessToken:string,filters:Record<string,string>={}):Promise<T> {
    return this.request(`/v1/admin/revenue?${new URLSearchParams(filters)}`,{headers:this.authHeaders(accessToken)});
  }
  adminRevenueAdjust(accessToken:string,body:{ledgerId:number;amountVnd:number;kind:'refund'|'adjustment';reason:string;externalRef?:string}):Promise<Record<string,unknown>> {
    return this.request('/v1/admin/revenue',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  /** Phone + password sign-in; returns Supabase session tokens for setSession. */
  phoneLogin(phone:string,password:string):Promise<{access_token:string;refresh_token:string;expires_in?:number;expires_at?:number;token_type?:string}> {
    return this.request('/v1/auth/phone-login',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({phone,password})});
  }
  /** Sign-up verification channels set by admins (`verification`); email is the default. */
  authChannels():Promise<{email:boolean;sms:boolean;order:string[];verification?:SignupVerification}> {
    return this.request('/v1/auth/channels',{});
  }
  /** SMS sign-up: `start` before Firebase sends the 6-digit code, `complete` with the Firebase ID token and the new password. */
  /** Email sign-up pre-check before Supabase sends the code: 409 when the address already has an account. */
  emailSignupStart(email:string):Promise<{ok:true}> {
    return this.request('/v1/auth/email-signup',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action:'start',email})});
  }
  /** Password recovery by email: call before Supabase sends the 6-digit code. 404 when no account uses the address, 403 when admins switched email off. */
  emailResetStart(email:string):Promise<{ok:true}> {
    return this.request('/v1/auth/email-signup',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action:'reset-start',email})});
  }
  /** Leaves an unfinished email sign-up: deletes the caller's account only while it is still pending (no password yet). */
  emailSignupCancel(accessToken:string):Promise<{deleted:boolean}> {
    return this.request('/v1/auth/email-signup/cancel',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:'{}'});
  }
  phoneSignupStart(phone:string):Promise<{ok:true}> {
    return this.request('/v1/auth/phone-signup',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action:'start',phone})});
  }
  phoneSignupComplete(phone:string,idToken:string,password:string):Promise<{access_token:string;refresh_token:string;expires_in?:number;expires_at?:number;token_type?:string}> {
    return this.request('/v1/auth/phone-signup',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action:'complete',phone,idToken,password})});
  }
  /** Password recovery by SMS for accounts with a verified phone: `reset-start` before Firebase sends the code (404 when no account uses the number), then `reset` with the Firebase ID token and the new password. */
  phoneResetStart(phone:string):Promise<{ok:true}> {
    return this.request('/v1/auth/phone-signup',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action:'reset-start',phone})});
  }
  phoneReset(phone:string,idToken:string,password:string):Promise<{ok:true}> {
    return this.request('/v1/auth/phone-signup',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action:'reset',phone,idToken,password})});
  }
  adminVerificationSettings<T=AdminVerificationSettings>(accessToken:string,options:{historyPage?:number;pageSize?:number}={}):Promise<T> {
    const query=new URLSearchParams();
    if(options.historyPage)query.set('historyPage',String(options.historyPage));
    if(options.pageSize)query.set('pageSize',String(options.pageSize));
    return this.request(`/v1/admin/verification-settings${query.size?`?${query}`:''}`,{headers:this.authHeaders(accessToken)});
  }
  saveVerificationSettings(accessToken:string,body:{emailEnabled:boolean;smsEnabled:boolean;smsDailyLimit:number;revision:number;reason:string}):Promise<AdminVerificationSettings['settings']> {
    return this.request('/v1/admin/verification-settings',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  /** Gemini key metadata (last four characters only) and model for the AI workers. */
  adminAiSettings<T=AdminAiSettings>(accessToken:string,options:{historyPage?:number;pageSize?:number}={}):Promise<T> {
    const query=new URLSearchParams();
    if(options.historyPage)query.set('historyPage',String(options.historyPage));
    if(options.pageSize)query.set('pageSize',String(options.pageSize));
    return this.request(`/v1/admin/ai-settings${query.size?`?${query}`:''}`,{headers:this.authHeaders(accessToken)});
  }
  /** Rotates the Gemini key (checked with Google first) and/or changes the model; omit `key` to keep it. */
  saveAiSettings(accessToken:string,body:{model:string;key?:string;revision:number;reason:string}):Promise<AdminAiSettings['settings']> {
    return this.request('/v1/admin/ai-settings',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  /** Gemini usage and estimated cost for the last 7, 30 or 90 Vietnam days, and the month against the budget. */
  adminAiUsage<T=AdminAiUsage>(accessToken:string,options:{days?:7|30|90}={}):Promise<T> {
    return this.request(`/v1/admin/ai-usage${options.days?`?days=${options.days}`:''}`,{headers:this.authHeaders(accessToken)});
  }
  /** Sets the monthly Gemini budget in USD (null turns the warning off). Needs MFA. */
  saveAiBudget(accessToken:string,body:{budgetUsd:number|null;revision:number;reason:string}):Promise<{budgetUsd:number|null;revision:number;updatedAt:string}> {
    return this.request('/v1/admin/ai-usage',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  /** Records Google's monthly spend cap in VND (null clears it). Needs MFA. */
  saveAiSpendCap(accessToken:string,body:{spendCapVnd:number|null;revision:number;reason:string}):Promise<{spendCapVnd:number|null;revision:number;updatedAt:string}> {
    return this.request('/v1/admin/ai-usage',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  /** End-of-month forecast settings for the app; `scenario` says whether the caller's plan has the purchase scenario (false without a token). */
  forecastSettings(accessToken?:string,signal?:AbortSignal):Promise<ForecastSettings> {
    return this.request('/v1/forecast/settings',{headers:accessToken?this.authHeaders(accessToken):{Accept:'application/json'},signal});
  }
  adminForecastSettings<T=AdminForecastSettings>(accessToken:string):Promise<T> {
    return this.request('/v1/admin/forecast-settings',{headers:this.authHeaders(accessToken)});
  }
  saveForecastSettings(accessToken:string,body:{enabled:boolean;minHistoryDays:number;lookbackMonths:number;scenarioPlans:('free'|'plus'|'pro')[];accessPlans?:('free'|'plus'|'pro')[];revision:number;reason:string}):Promise<AdminForecastSettings['settings']> {
    return this.request('/v1/admin/forecast-settings',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  adminBackups<T=AdminBackups>(accessToken:string):Promise<T> {
    return this.request('/v1/admin/backups',{headers:this.authHeaders(accessToken)});
  }
  saveBackupSettings(accessToken:string,body:BackupSettingsValue&{revision:number;reason:string}):Promise<AdminBackups['settings']> {
    return this.request('/v1/admin/backups',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({action:'settings',...body})});
  }
  requestBackupRun(accessToken:string,reason:string):Promise<BackupRun> {
    return this.request('/v1/admin/backups',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({action:'run',reason})});
  }
  accountPhone(accessToken:string,body:{phone:string;action?:'attach'|'send'|'verify'|'firebase';challengeId?:string;code?:string;idToken?:string}):Promise<Record<string,unknown>> {
    return this.request('/v1/account/phone',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  announcements(query:{channel:'play'|'apk'|'web';versionCode?:number;locale?:string},accessToken?:string|null):Promise<import('@picket/domain').AnnouncementFeed> {
    const params=new URLSearchParams({channel:query.channel,locale:query.locale??'vi',...(query.versionCode?{versionCode:String(query.versionCode)}:{})});
    return this.request(`/v1/announcements?${params}`,accessToken?{headers:this.authHeaders(accessToken)}:{});
  }
  adminAnnouncements<T=Record<string,unknown>>(accessToken:string):Promise<T> {
    return this.request('/v1/admin/announcements',{headers:this.authHeaders(accessToken)});
  }
  saveAnnouncement(accessToken:string,announcement:Record<string,unknown>,reason:string):Promise<Record<string,unknown>> {
    return this.request('/v1/admin/announcements',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({announcement,reason})});
  }
  adminReleases<T=Record<string,unknown>>(accessToken:string):Promise<T> {
    return this.request('/v1/admin/releases',{headers:this.authHeaders(accessToken)});
  }
  saveRelease(accessToken:string,release:Record<string,unknown>,reason:string):Promise<Record<string,unknown>> {
    return this.request('/v1/admin/releases',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({release,reason})});
  }
  /** Landing APK releases, newest first. */
  adminLandingReleases(accessToken:string,options:{page?:number;pageSize?:number}={}):Promise<LandingApkReleasePage> {
    const query=new URLSearchParams();
    if(options.page)query.set('page',String(options.page));
    if(options.pageSize)query.set('pageSize',String(options.pageSize));
    return this.request(`/v1/admin/landing-releases${query.size?`?${query}`:''}`,{headers:this.authHeaders(accessToken)});
  }
  /** Creates the upload record and returns one signed URL per part (`partBytes` each, 45 MiB: the Free-plan object cap is 50 MB); the browser PUTs every part, then calls `landingReleaseAction('submit')`. */
  createLandingUpload(accessToken:string,body:{bytes:number;notes:string}):Promise<LandingApkUpload> {
    return this.request('/v1/admin/landing-releases',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({action:'create',...body})});
  }
  landingReleaseAction(accessToken:string,action:'submit'|'publish'|'rollback',id:string):Promise<LandingApkRelease> {
    return this.request('/v1/admin/landing-releases',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({action,id})});
  }
  adminPlanLimits<T=Record<string,unknown>>(accessToken:string):Promise<T> {
    return this.request('/v1/admin/plan-limits',{headers:this.authHeaders(accessToken)});
  }
  savePlanLimit(accessToken:string,body:{plan:'free'|'plus'|'pro';limit:number;revision:number;reason:string}):Promise<Record<string,unknown>> {
    return this.request('/v1/admin/plan-limits',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(body)});
  }
  adminPromotions<T=Record<string,unknown>>(accessToken:string):Promise<T> {
    return this.request('/v1/admin/promotions',{headers:this.authHeaders(accessToken)});
  }
  savePromotion(accessToken:string,promotion:Record<string,unknown>,reason:string):Promise<Record<string,unknown>> {
    return this.request('/v1/admin/promotions',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({promotion,reason})});
  }
  adminPermissions<T=Record<string,unknown>>(accessToken:string,userId?:string):Promise<T> {
    return this.request(`/v1/admin/permissions${userId?`?userId=${encodeURIComponent(userId)}`:''}`,{headers:this.authHeaders(accessToken)});
  }
  updatePermission(accessToken:string,input:{userId:string;permission:string;allowed:boolean;expiresAt:string|null;revision:number;reason:string}):Promise<Record<string,unknown>> {
    return this.request('/v1/admin/permissions',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(input)});
  }
  updatePermissionGroup(accessToken:string,body:Record<string,unknown>,reason:string):Promise<Record<string,unknown>> {
    return this.request('/v1/admin/permission-groups',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify({body,reason})});
  }

  adminAccountAction(accessToken: string,input:{action:string;userId:string;reason:string;requestId:string}):Promise<{updated:boolean}> {
    return this.request('/v1/admin/account-action',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(input)});
  }

  adminExports<T=Record<string,unknown>>(accessToken:string,id?:string):Promise<T>{return this.request(`/v1/admin/exports${id?`?id=${encodeURIComponent(id)}`:''}`,{headers:this.authHeaders(accessToken)});}
  requestAdminExport(accessToken:string,input:{section:string;filters:Record<string,unknown>;reason:string;requestId:string}):Promise<{id:string;status:string}>{return this.request('/v1/admin/exports',{method:'POST',headers:this.jsonAuthHeaders(accessToken),body:JSON.stringify(input)});}

  adminPortal<T = Record<string, unknown>>(accessToken: string, section: string, filters: Record<string, string | number> = {}): Promise<T> {
    const query = new URLSearchParams({section});
    for (const [key, value] of Object.entries(filters)) query.set(key, String(value));
    return this.request(`/v1/admin/portal?${query}`, {headers: this.authHeaders(accessToken)});
  }

  adminMutate(accessToken: string, input: {action: string; body: Record<string, unknown>; reason: string; requestId: string}): Promise<{updated: boolean; id: string}> {
    return this.request('/v1/admin/portal', {method: 'POST', headers: this.jsonAuthHeaders(accessToken), body: JSON.stringify(input)});
  }

  private authHeaders(accessToken: string): HeadersInit {
    // Administrative endpoints preserve the caller's token; no service secret
    // is present in this client or in browser/mobile bundles.
    if (!accessToken.trim()) throw new ApiError("Missing access token", 401);
    return { authorization: `Bearer ${accessToken}` };
  }

  private jsonAuthHeaders(accessToken: string): HeadersInit {
    return {
      ...this.authHeaders(accessToken),
      "content-type": "application/json",
    };
  }

  private async request<T>(path: string, init: PicketRequestInit = {}): Promise<T> {
    const { timeoutMs = this.requestTimeoutMs, ...fetchInit } = init;
    const controller = new AbortController();
    const externalSignal = fetchInit.signal;
    let timedOut = false;
    const abortFromCaller = () => controller.abort();
    if (externalSignal?.aborted) controller.abort();
    externalSignal?.addEventListener("abort", abortFromCaller, { once: true });
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    let response: Response;
    try {
      response = await this.fetcher(`${this.baseUrl}${path}`, {
        ...fetchInit,
        signal: controller.signal,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "AbortError" &&
        !timedOut
      ) {
        throw error;
      }
      throw new ApiError("Không thể kết nối đến Picket API", 0, error);
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener("abort", abortFromCaller);
    }

    const contentType = response.headers.get("content-type") ?? "";
    const body = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      const message =
        body && typeof body === "object" && "error" in body
          ? String(body.error)
          : `Picket API trả về lỗi ${response.status}`;
      throw new ApiError(message, response.status, body);
    }

    return body as T;
  }
}
