# Graph Report - PDF-Lingua  (2026-12-02)

## Corpus Check
- 315 files · ~926,160 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 5041 nodes · 11673 edges · 238 communities (108 shown, 130 thin omitted)
- Extraction: 86% EXTRACTED · 14% INFERRED · 0% AMBIGUOUS · INFERRED: 1579 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Test Suite: Document Access Control
- Processing History & Audit Records
- Authentication & User Management
- Test Suite: Permissions
- Services Admin Service
- auth.js
- workspace.js
- Processing History & Audit Records
- Test Suite: Background Jobs Api
- pricing.js
- OCR & Image Preprocessing Engine
- Database Migration (Env)
- Translation & Chunking Pipeline
- sidebar.js
- Translation & Chunking Pipeline
- Test Suite: Avatar Schema
- PDF Parsing & Layout Analysis
- Processing History & Audit Records
- Async Job & PDF Ingestion
- test_frontend_responsive.js
- Processing History & Audit Records
- Async Job & PDF Ingestion
- Test Suite: Docx Export
- admin.js
- Tests Conftest
- Test Suite: Frontend Avatar Lifecycle
- Test Suite: Frontend Avatar Sync
- initFeedbackFormController()
- Test Suite: Frontend Avatar Upload
- test_frontend_background_jobs.js
- PDF Parsing & Layout Analysis
- Test Suite: Services
- Test Suite: Frontend Avatar Crop
- Test Suite: Avatar Schema
- Authentication & User Management
- Test Suite: Page Selection
- steps
- Test Suite: Document Access Control
- Test Suite: Avatar Storage
- Processing History & Audit Records
- Test Suite: Frontend Quota Dashboard
- Test Suite: Ai Summary Quality
- Services Storage Service
- test_frontend_role_limits.js
- Test Suite: Layout Metrics
- test_frontend_dark_theme.js
- Services Export Service
- Test Suite: Frontend Avatar Modal
- test_frontend_history.js
- test_frontend_upload_page_lock.js
- test_frontend_login.js
- test_frontend_sidebar.js
- PDF Parsing & Layout Analysis
- test_frontend_validation.js
- test_page_translation_persistence_api.py
- Processing History & Audit Records
- Test Suite: Files Lost And
- BatchOrchestrator
- test_frontend_admin_users_and_tx.js
- .clear_all()
- test_api_process.py
- test_frontend_pricing.js
- test_frontend_ai_summary.js
- initWelcomeFeedbackForm()
- test_frontend_admin_service_usage.js
- ai_copilot.js
- Async Job & PDF Ingestion
- Test Suite: Memory Optimization
- Test Suite: Avatar Serving
- Test Suite: Files Lost And
- pdf_preview.js
- MockElement
- Element
- Test Suite: Exceptions Logging
- Test Suite: Ai Summary Quality
- FeedbackStatus
- test_upload_security.py
- upload.js
- Processing History & Audit Records
- AIService
- Test Suite: Deskew
- Test Suite: Batch Zip
- AI Copilot & Document QA
- Api Documents
- Test Suite: Size Page Limits
- test_frontend_page_translation.js
- test_frontend_url_route_guard.js
- updates
- AI Copilot & Document QA
- Tests Benchmark Runner
- Tests Conftest
- Services Storage Service
- Test Suite: Frontend Export
- Database Migration (Create Processing Hi)
- test_dark_theme.py
- test_frontend_batch_processor.js
- Test Suite: Frontend Quota Dashboard
- test_frontend_batch_queue.js
- test_frontend_export.js
- ._call_bai_api()
- ._generate_mock_chat_response()
- AI Copilot & Document QA
- TestAIChatLanguageSynchronization
- Test Suite: Ai Citations
- Test Suite: Progress Tracking
- ai_summary.js
- Test Suite: Frontend Page Selection
- Test Suite: Ai Citations
- _make_pdf()
- test_frontend_routing_and_navigation.js
- PDF Parsing & Layout Analysis
- Test Suite: Frontend Split View
- Tests Verify I18N Parity
- Translation & Chunking Pipeline
- .screen_user_input()
- .sanitize_document_context()
- TestAIChatAuthAndRBAC
- TestAIChatValidationAndErrorHandling
- Test Suite: Dataset Preparation
- .redact_sensitive_output()
- .summarize_text()
- TestAIChatDailyQuota
- ._build_summarize_prompt()
- TestAIChatDocumentIsolation
- TestAIChatAntiHallucinationAndGroundedne
- TestAIChatQueryScopingPDFL138
- TestAIChatSystemKnowledge
- Async Job & PDF Ingestion
- Core Database
- Core Exceptions
- CaseInsensitiveEnum
- ._split_into_chunks()
- Test Suite: Ai Api
- Test Suite: Ai Api
- Test Suite: Ai Copilot Quality
- Test Suite: Ai Summary Quality
- vercel
- PDF Parsing & Layout Analysis
- vercel.json
- Async Job & PDF Ingestion
- Tests Measure Memory Before After
- Test Suite: Ai Api
- Test Suite: Ai Citations
- Test Suite: Ai Citations
- Test Suite: Ai Citations
- Authentication & User Management
- Test Suite: Permissions
- isolated_async_worker()
- auth_users()
- theme.js
- Authentication & User Management
- Authentication & User Management
- Async Job & PDF Ingestion
- Authentication & User Management
- Test Suite: Size Page Limits
- Services Storage Service
- Documentation: Readme
- Test Suite: Avatar Schema
- Test Suite: Avatar Api
- Test Suite: Avatar Lifecycle Integration
- Test Suite: Avatar Serving
- Test Suite: Document Model
- Processing History & Audit Records
- Processing History & Audit Records
- Processing History & Audit Records
- ultra_db()
- Test Suite: Basic
- Settings
- Test Suite: Ai Api
- test_download_inactive_account_returns_4
- Authentication & User Management
- test_sqli_login_and_search_endpoints_blo
- test_download_translated_with_original_n
- test_download_original_fallback_to_origi
- test_download_valid_all_types()
- test_download_export_service_pdf_excepti
- test_download_export_service_txt_excepti
- test_download_empty_payload_dict()
- test_download_invalid_token_returns_401(
- test_download_expired_token_returns_401(
- test_download_valid_user_success()
- test_download_ignores_document_id_and_do
- test_download_headers_standard_txt()
- test_download_headers_special_characters
- test_download_all_4_export_types_header_
- test_download_compatibility_txt_utf8_bom
- Processing History & Audit Records

## God Nodes (most connected - your core abstractions)
1. `UserRole` - 230 edges
2. `User` - 226 edges
3. `AIService` - 99 edges
4. `HistoryService` - 76 edges
5. `Base` - 75 edges
6. `NotFoundException` - 72 edges
7. `SubscriptionService` - 70 edges
8. `StorageService` - 69 edges
9. `BadRequestException` - 69 edges
10. `PDFService` - 64 edges

## Surprising Connections (you probably didn't know these)
- `test_job_manager_progress_with_selected_pages()` --uses--> `JobStatus`  [INFERRED]
  Code/backend/tests/test_page_selection.py → Code/backend/app/services/job_service.py
- `test_processing_result_response_backward_compatibility_defaults()` --uses--> `ProcessingResultResponse`  [INFERRED]
  Code/backend/tests/test_page_translation_pipeline.py → Code/backend/app/schemas/processing_history.py
- `test_delete_history_success_with_result_file()` --uses--> `Document`  [INFERRED]
  Code/backend/tests/test_history_delete.py → Code/backend/app/models/document.py
- `test_history_full_lifecycle_and_document_safety()` --uses--> `Document`  [INFERRED]
  Code/backend/tests/test_history_delete.py → Code/backend/app/models/document.py
- `TestAISummarizeDocumentIsolationAndAudit` --uses--> `ActionType`  [INFERRED]
  Code/backend/tests/test_ai_api.py → Code/backend/app/models/processing_history.py

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Academic Document Copilot Assistant** — docs_ai_design_pdf_processing_and_ai_pipeline_ai_copilot_assistant, docs_workflows_business_workflows_workflow_copilot_qa, docs_software_requirement_specification_srs_specification_fr_ai_copilot [EXTRACTED 1.00]
- **End-to-End PDF Translation & OCR Pipeline** — docs_ai_design_pdf_processing_and_ai_pipeline_hybrid_fast_path, docs_ai_design_pdf_processing_and_ai_pipeline_smart_layout_engine, docs_ai_design_pdf_processing_and_ai_pipeline_smart_chunking, docs_ai_design_pdf_processing_and_ai_pipeline_translation_orchestrator [EXTRACTED 1.00]
- **VietQR Payment & Subscription Lifecycle** — docs_pricing_plans_pricing_plans_pro_tier_monthly, docs_pricing_plans_pricing_plans_quota_reset_rules, docs_workflows_business_workflows_workflow_subscription [EXTRACTED 1.00]

## Communities (238 total, 130 thin omitted)

### Community 0 - "Test Suite: Document Access Control"
Cohesion: 0.02
Nodes (71): run_migrations_offline(), run_migrations_online(), downgrade(), upgrade(), downgrade(), upgrade(), cancel_processing_job(), get_job_status() (+63 more)

### Community 1 - "Processing History & Audit Records"
Cohesion: 0.02
Nodes (88): get_me(), cancel_my_subscription(), check_transaction_status(), get_billing_invoice(), get_my_billing_history(), get_my_subscription(), get_pricing_plans(), payment_webhook() (+80 more)

### Community 2 - "Authentication & User Management"
Cohesion: 0.01
Nodes (85): delete_avatar(), upload_avatar(), BadRequestException, hash_password(), verify_password(), AvatarUploadResponse, PasswordChangeRequest, TokenResponse (+77 more)

### Community 3 - "Test Suite: Permissions"
Cohesion: 0.02
Nodes (72): list_user_documents(), get_user_limits(), seed_default_admin(), User, test_seed_admin_creates_new_admin_user(), test_seed_admin_elevates_existing_free_user(), test_seed_admin_is_idempotent(), test_seed_admin_multiple_comma_separated_emails() (+64 more)

### Community 4 - "Services Admin Service"
Cohesion: 0.04
Nodes (34): approve_transaction(), get_feedback_detail(), get_system_stats(), list_access_logs(), list_feedbacks(), list_transactions(), list_users(), reject_transaction() (+26 more)

### Community 5 - "auth.js"
Cohesion: 0.06
Nodes (96): applyAvatarPreview(), authFetch(), blockIfUploadLocked(), clearAccountAlert(), clearAlert(), clearAlertInElement(), clearAllFieldErrors(), clearAuthRouteHash() (+88 more)

### Community 6 - "workspace.js"
Cohesion: 0.10
Nodes (87): acquireSingleUploadLock(), cancelActiveJob(), canUseAuthenticatedPageApi(), checkIsOtherViewActive(), cleanupProgressTracking(), clearActiveJobFromStorage(), clearPageBarError(), closeBgWidget() (+79 more)

### Community 7 - "Processing History & Audit Records"
Cohesion: 0.09
Nodes (40): ForbiddenException, NotFoundException, ActionType, ProcessingStatus, ProcessingHistoryCreate, HistoryService, test_api_delete_history_endpoint(), test_cleanup_expired_histories_forbidden_other_user() (+32 more)

### Community 8 - "Test Suite: Background Jobs Api"
Cohesion: 0.04
Nodes (21): create_processing_job(), _execute_pdf_background_job(), on_progress(), JobCancelledException, _persist_failed_history_once(), log_requests_middleware(), JobStatus, execute_pdf_job_sync() (+13 more)

### Community 9 - "pricing.js"
Cohesion: 0.09
Nodes (78): applyQuotaThresholdStyles(), bindGlobalSyncEvents(), buildFallbackCheckoutData(), calculateQuotaPercent(), closeCheckoutModal(), closeInvoiceModal(), closePricingView(), closeQuotaExceededModal() (+70 more)

### Community 10 - "OCR & Image Preprocessing Engine"
Cohesion: 0.05
Nodes (6): OCRService, run_benchmark(), TestOCRIntegrationPipeline, TestOrientationCorrection, TestParallelPDFProcessing, test_ocr_service_availability()

### Community 11 - "Database Migration (Env)"
Cohesion: 0.06
Nodes (23): _resolve_database_url(), main(), scan_repository(), generate_mixed_pdf(), build_dataset(), create_directories(), generate_complex_pdf(), generate_multi_column_digital() (+15 more)

### Community 12 - "Translation & Chunking Pipeline"
Cohesion: 0.05
Nodes (35): TranslationService, test_e2e_long_document_chunking_and_order(), test_translate_pages_empty_list(), test_translate_pages_multi_page_preserves_order_and_aggregates(), test_translate_pages_non_contiguous_page_selection(), test_translate_pages_skips_blank_and_empty_pages_while_preserving_page_numbers(), test_translation_service_chunking(), test_translation_service_chunking_with_spaced_newlines() (+27 more)

### Community 13 - "sidebar.js"
Cohesion: 0.10
Nodes (73): blockIfUploadLocked(), closeDocumentDeleteConfirmModal(), closeDocumentDetailModal(), closeDocumentsView(), closeHistoryDeleteConfirmModal(), closeHistoryView(), closeMobileSidebar(), confirmDocumentDelete() (+65 more)

### Community 14 - "Translation & Chunking Pipeline"
Cohesion: 0.05
Nodes (16): calculate_cer(), calculate_text_similarity(), calculate_wer(), evaluate_text(), EvaluationResult, levenshtein_distance(), normalize_text(), calculate_bleu_score() (+8 more)

### Community 15 - "Test Suite: Avatar Schema"
Cohesion: 0.03
Nodes (30): validate_security_configuration(), lifespan(), pricing_test_env(), test_admin_subscribing_and_expiring_never_loses_admin_role(), test_cancel_subscription_disables_auto_renew_while_preserving_active_access(), test_get_pricing_plans_includes_ultra_tier(), test_get_pricing_plans_public_returns_free_and_pro_tiers(), test_my_subscription_for_free_user_returns_default_quotas() (+22 more)

### Community 16 - "PDF Parsing & Layout Analysis"
Cohesion: 0.06
Nodes (11): PDFService, measure_comparison(), TestBlankPageDetection, TestHybridFastPath, test_pdf_service_invalid_and_edge_case_handling(), test_pdf_service_max_pages_constraint(), test_pdf_service_multi_column_reading_order(), test_pdf_service_page_count_and_validation() (+3 more)

### Community 17 - "Processing History & Audit Records"
Cohesion: 0.06
Nodes (19): delete_history_record(), get_history_result(), ApiResponse, ErrorResponse, HistoryCleanupResponse, HistoryDeleteResponse, ProcessingHistoryBase, ProcessingHistoryResponse (+11 more)

### Community 18 - "Async Job & PDF Ingestion"
Cohesion: 0.07
Nodes (3): Job, JobManager, TestJobService

### Community 19 - "test_frontend_responsive.js"
Cohesion: 0.07
Nodes (34): assert, CDPClient, createWebSocket(), crypto, evalWithHelpers(), { execFileSync, spawn }, findBrowserExecutable(), FRONTEND_DIR (+26 more)

### Community 20 - "Processing History & Audit Records"
Cohesion: 0.08
Nodes (21): cleanup_expired_histories(), get_history_detail(), list_user_histories(), _create_document(), _create_user(), _make_dummy_request(), _run_async(), test_get_history_detail_forbidden_for_other_user() (+13 more)

### Community 21 - "Async Job & PDF Ingestion"
Cohesion: 0.07
Nodes (26): _normalize_extracted_pages(), process_compatibility_endpoint(), retranslate(), submit_feedback(), upload_and_translate(), BatchDownloadRequest, DownloadRequest, FeedbackRequest (+18 more)

### Community 22 - "Test Suite: Docx Export"
Cohesion: 0.07
Nodes (22): get_current_user(), get_optional_current_user(), test_missing_or_invalid_jwt_rejected(), test_tenant_isolation_cross_user_file_unmodifiable(), test_pdfl_94_1_delete_unauthenticated_returns_401(), test_pdfl_95_download_unauthenticated_returns_401(), make_mock_user(), test_download_api_invalid_format_returns_422() (+14 more)

### Community 23 - "admin.js"
Cohesion: 0.16
Nodes (49): bindTrafficChartEvents(), clearLogUserFilter(), closeAdminView(), closeConfirmModal(), closeFeedbackDetailModal(), computeNiceAxisScale(), escapeHtml(), executeApproveTransaction() (+41 more)

### Community 24 - "Tests Conftest"
Cohesion: 0.05
Nodes (21): admin_user(), corrupted_pdf(), db_session(), disable_rate_limiting_during_tests(), empty_pdf(), fake_pdf_exe(), fake_pdf_txt(), free_user() (+13 more)

### Community 25 - "Test Suite: Frontend Avatar Lifecycle"
Cohesion: 0.05
Nodes (15): assert, authSource, ClassList, createIntegrationEnv(), Element, fs, MockCanvas, MockCanvasContext (+7 more)

### Community 26 - "Test Suite: Frontend Avatar Sync"
Cohesion: 0.05
Nodes (15): assert, ClassList, createSyncEnv(), Element, fs, MockCanvas, MockCanvasContext, MockFormData (+7 more)

### Community 27 - "initFeedbackFormController()"
Cohesion: 0.08
Nodes (44): createUploadPageLockManager(), acquireLock(), applyElementLockState(), cloneMeta(), emitLockChange(), getLockState(), isLockedBy(), normalizeSource() (+36 more)

### Community 28 - "Test Suite: Frontend Avatar Upload"
Cohesion: 0.05
Nodes (14): assert, ClassList, createEnv(), Element, fs, MockCanvas, MockCanvasContext, MockFormData (+6 more)

### Community 29 - "test_frontend_background_jobs.js"
Cohesion: 0.06
Nodes (15): appSource, assert, authSource, ClassList, createTestEnvironment(), Element, fs, MockEventSource (+7 more)

### Community 30 - "PDF Parsing & Layout Analysis"
Cohesion: 0.12
Nodes (18): preview_document_file(), AuthUserFixture, create_custom_page_pdf_bytes(), _create_db_document(), test_http_endpoint_inline_stream_admin_200(), test_http_endpoint_inline_stream_compat_route_200(), test_http_endpoint_inline_stream_cross_tenant_idor_403(), test_http_endpoint_inline_stream_nonexistent_404() (+10 more)

### Community 31 - "Test Suite: Services"
Cohesion: 0.12
Nodes (25): ExportService, test_e2e_export_txt_and_pdf(), test_export_pdf_all_4_export_types_sections_and_content(), test_export_pdf_multipage_pagination_and_special_characters(), test_export_pdf_structural_validity_and_pypdf_reader(), test_export_pdf_vietnamese_unicode_text_extraction(), test_export_service_pdf(), test_export_service_pdf_4_types() (+17 more)

### Community 32 - "Test Suite: Frontend Avatar Crop"
Cohesion: 0.06
Nodes (13): assert, ClassList, createCropEnv(), Element, fs, MockCanvas, MockCanvasContext, MockLocalStorage (+5 more)

### Community 33 - "Test Suite: Avatar Schema"
Cohesion: 0.06
Nodes (15): change_password(), login(), logout(), _record_access_log(), register(), update_me(), parse_device_summary(), test_network_ip_extraction_and_device_summary() (+7 more)

### Community 34 - "Authentication & User Management"
Cohesion: 0.05
Nodes (15): create_access_token(), decode_access_token(), usage_test_env(), ai_test_env(), api_test_env(), test_change_password_unauthenticated_and_tokens(), test_get_me_expired_token(), test_get_me_user_not_found() (+7 more)

### Community 35 - "Test Suite: Page Selection"
Cohesion: 0.09
Nodes (30): parse_page_selection(), create_multi_page_pdf(), test_api_process_compat_endpoint_success(), test_api_process_invalid_pages_format_returns_400(), test_api_process_jobs_endpoint_with_pages_validation(), test_api_process_pages_out_of_bounds_returns_400(), test_api_process_reverse_range_returns_400(), test_api_process_valid_selected_pages_success() (+22 more)

### Community 36 - "steps"
Cohesion: 0.06
Nodes (37): defaults, name, runs-on, steps, timeout-minutes, concurrency, cancel-in-progress, group (+29 more)

### Community 37 - "Test Suite: Document Access Control"
Cohesion: 0.06
Nodes (17): Document, test_pdfl_94_1_admin_can_delete_user_document(), test_pdfl_94_1_delete_db_commit_failure_rolls_back_and_restores_file(), test_pdfl_94_1_delete_other_user_document_returns_404_and_preserves_data(), test_pdfl_94_1_delete_owner_success_removes_db_and_file(), test_pdfl_94_1_delete_storage_failure_aborts_db_deletion(), in_memory_db(), setup_users_and_doc() (+9 more)

### Community 38 - "Test Suite: Avatar Storage"
Cohesion: 0.11
Nodes (13): create_test_image_bytes(), test_atomic_write_cleans_up_on_failure(), test_cleanup_old_avatars(), test_cross_tenant_avatar_access_isolation(), test_detect_image_format_exact_magic_bytes(), test_invalid_user_id_rejected(), test_path_traversal_attempts_blocked(), test_reject_disallowed_formats() (+5 more)

### Community 39 - "Processing History & Audit Records"
Cohesion: 0.07
Nodes (14): assert, ClassList, createBillingApiTestEnv(), mockWindow, reg(), fs, htmlSource, MockElement (+6 more)

### Community 40 - "Test Suite: Frontend Quota Dashboard"
Cohesion: 0.07
Nodes (25): aiCopilotSource, assert, fs, htmlSource, path, vm, workspaceSource, assert (+17 more)

### Community 41 - "Test Suite: Ai Summary Quality"
Cohesion: 0.11
Nodes (13): setup_logger(), check_sqlite_integrity(), main(), parse_args(), perform_online_backup(), prune_old_backups(), resolve_sqlite_path(), restore_from_backup() (+5 more)

### Community 42 - "Services Storage Service"
Cohesion: 0.11
Nodes (7): StorageService, access_control_env(), test_pdfl_214_2_path_traversal_read_write_delete_isolation(), test_pdfl_214_2_sanitize_filename_encoded_and_special_cases(), test_pdfl_90_storage_service_delete_file(), test_pdfl_90_storage_service_sanitize_filename(), test_pdfl_90_storage_service_save_and_retrieve_file()

### Community 43 - "test_frontend_role_limits.js"
Cohesion: 0.07
Nodes (11): assert, authSource, ClassList, createTestEnvironment(), Element, fs, MockLocalStorage, path (+3 more)

### Community 44 - "Test Suite: Layout Metrics"
Cohesion: 0.10
Nodes (8): calculate_column_order_score(), calculate_paragraph_structure_score(), calculate_reading_order_score(), calculate_table_structure_score(), evaluate_layout(), LayoutEvaluationResult, _split_paragraphs(), TestLayoutEvaluationMetrics

### Community 46 - "test_frontend_dark_theme.js"
Cohesion: 0.06
Nodes (22): assert, createThemeManager, cssDir, filesToCheck, fs, i18nContent, indexHtml, mediaQueryListeners (+14 more)

### Community 47 - "Services Export Service"
Cohesion: 0.10
Nodes (10): add_bullet(), add_heading_1(), add_heading_2(), add_heading_3(), add_image_box(), add_p(), build_docx_and_md(), format_cell_text() (+2 more)

### Community 48 - "Test Suite: Frontend Avatar Modal"
Cohesion: 0.08
Nodes (11): assert, ClassList, createEnv(), Element, fs, MockLocalStorage, path, runSuite() (+3 more)

### Community 49 - "test_frontend_history.js"
Cohesion: 0.08
Nodes (12): assert, ClassList, createTestEnvironment(), fs, htmlSource, main(), MockElement, path (+4 more)

### Community 50 - "test_frontend_upload_page_lock.js"
Cohesion: 0.08
Nodes (14): adminSource, appSource, assert, authSource, createTestEnv(), fs, i18nSource, indexHtml (+6 more)

### Community 51 - "test_frontend_login.js"
Cohesion: 0.08
Nodes (10): assert, ClassList, createEnv(), Element, fs, MockLocalStorage, path, runAuthHashScenario() (+2 more)

### Community 52 - "test_frontend_sidebar.js"
Cohesion: 0.09
Nodes (12): assert, ClassList, createTestEnvironment(), fs, htmlSource, main(), MockElement, path (+4 more)

### Community 53 - "PDF Parsing & Layout Analysis"
Cohesion: 0.08
Nodes (23): AI Copilot QA & Summarizer Pipeline, Hybrid Fast Path Page Classifier, Smart Sentence & Script Chunking, Smart Reading Flow Layout Engine, Multi-engine Translation Orchestrator, Free Tier Plan Limits, Pro VIP Annual Subscription Plan, Pro VIP Monthly Subscription Plan (+15 more)

### Community 54 - "test_frontend_validation.js"
Cohesion: 0.08
Nodes (12): assert, createFeedbackAppEnvironment(), createFreshEnvironment(), fs, htmlContent, htmlPath, jsContent, jsPath (+4 more)

### Community 55 - "test_page_translation_persistence_api.py"
Cohesion: 0.17
Nodes (14): get_history_page_detail(), get_history_pages(), update_history_page_result(), _run_async(), _sample_non_contiguous_pages(), _seed_history_with_pages(), test_anti_idor_blocks_other_user_and_allows_admin(), test_get_history_pages_success_preserves_original_page_numbers() (+6 more)

### Community 56 - "Processing History & Audit Records"
Cohesion: 0.07
Nodes (9): ProcessingHistory, test_admin_stats_api_returns_services_breakdown(), test_service_usage_aggregates_successful_actions_correctly(), test_service_usage_strictly_excludes_failed_and_pending_records(), TestAISummarizeDocumentIsolationAndAudit, TestAISummarizeServiceErrorHandling, test_pdfl_214_3_admin_can_access_and_delete_user_history(), test_pdfl_214_3_cleanup_anti_idor() (+1 more)

### Community 57 - "Test Suite: Files Lost And"
Cohesion: 0.08
Nodes (12): create_blank_pdf_bytes(), create_sample_pdf_bytes(), test_pdfl_108_extraction_response_structure_and_text(), test_pdfl_112_blank_page_without_text_raises_422(), test_pdfl_112_zero_page_pdf_raises_400(), test_pdfl_96_reject_corrupt_pdf(), test_pdfl_96_reject_fake_magic_bytes(), test_pdfl_96_reject_file_exceeding_free_limit() (+4 more)

### Community 59 - "test_frontend_admin_users_and_tx.js"
Cohesion: 0.08
Nodes (11): adminJsSource, assert, ClassList, componentsCssSource, createEnv(), fs, htmlSource, i18nJsSource (+3 more)

### Community 60 - ".clear_all()"
Cohesion: 0.08
Nodes (8): SlidingWindowLimiter, client(), reset_limiter_state(), test_rate_limiter_blocks_excessive_feedback(), test_rate_limiter_blocks_excessive_login_attempts(), test_rate_limiter_blocks_excessive_registration_attempts(), test_rate_limiter_bypassed_when_disabled(), test_sliding_window_limiter_unit_logic()

### Community 61 - "test_api_process.py"
Cohesion: 0.08
Nodes (8): create_multipage_pdf_bytes(), create_test_pdf_bytes(), test_download_headers_standard_pdf(), test_download_headers_vietnamese_unicode_and_spaces(), test_download_roles_free_pro_admin_all_succeed(), test_download_without_token_returns_401(), test_upload_and_translate_success(), test_upload_exceeds_max_pages()

### Community 62 - "test_frontend_pricing.js"
Cohesion: 0.09
Nodes (12): assert, ClassList, createPricingTestEnv(), fs, htmlSource, main(), MockElement, path (+4 more)

### Community 63 - "test_frontend_ai_summary.js"
Cohesion: 0.09
Nodes (10): aiSummarySource, assert, ClassList, createTestEnvironment(), fs, htmlSource, MockElement, path (+2 more)

### Community 64 - "initWelcomeFeedbackForm()"
Cohesion: 0.15
Nodes (23): initWelcomeController(), initWelcomeFeedbackForm(), clearFeedbackAlert(), formatBackendFeedbackError(), getAuthToken(), getAuthUser(), getStorageSafe(), prefillUserFields() (+15 more)

### Community 65 - "test_frontend_admin_service_usage.js"
Cohesion: 0.10
Nodes (10): adminJsSource, assert, ClassList, componentsCssSource, createAdminTestEnv(), fs, htmlSource, MockElement (+2 more)

### Community 66 - "ai_copilot.js"
Cohesion: 0.23
Nodes (23): appendAssistantMessage(), appendErrorMessage(), appendUserMessage(), clearChatHistory(), closeCopilotDrawer(), escapeHtml(), formatCurrentTime(), getAuthToken() (+15 more)

### Community 67 - "Async Job & PDF Ingestion"
Cohesion: 0.11
Nodes (9): batch_download_results(), download_result(), ExportFormat, ExportTargetType, add_body_paragraphs(), add_paragraphs(), test_download_request_format_accepted_values(), test_unit_export_docx_validation_bilingual_missing_original() (+1 more)

### Community 69 - "Test Suite: Avatar Serving"
Cohesion: 0.11
Nodes (10): get_user_avatar(), create_image_bytes(), test_serve_avatar_blocks_hidden_and_tmp_and_env_files(), test_serve_avatar_cannot_access_files_outside_user_directory(), test_serve_avatar_invalid_user_id_raises_404(), test_serve_avatar_non_existent_file_raises_404(), test_serve_avatar_path_traversal_attempts_blocked(), test_serve_avatar_security_and_caching_headers() (+2 more)

### Community 70 - "Test Suite: Files Lost And"
Cohesion: 0.11
Nodes (10): create_password_protected_pdf_bytes(), test_download_compatibility_multipage_and_special_chars(), test_download_compatibility_pdf_pypdf_parsing(), generate_pdf_buffer(), setup_auth_for_export(), test_e2e_digital_pdf_pipeline(), test_e2e_full_pipeline_multi_target_export_and_empty_validation(), test_e2e_pipeline_export_compatibility_txt_and_pdf() (+2 more)

### Community 71 - "pdf_preview.js"
Cohesion: 0.27
Nodes (19): cleanupPdfPreview(), clearPreviewError(), getEl(), getURL(), goToPage(), handleViewportResize(), initPdfPreviewListeners(), loadPdfPreview() (+11 more)

### Community 72 - "MockElement"
Cohesion: 0.12
Nodes (4): ClassList, createMockEnvironment(), getOrCreate(), MockElement

### Community 74 - "Test Suite: Exceptions Logging"
Cohesion: 0.11
Nodes (12): SamplePayload, test_bad_request_exception_handling(), test_logger_initialization(), test_not_found_exception_handling(), test_unauthorized_exception_handling(), test_unhandled_exception_handling(), test_validation_error_handling(), trigger_bad_request() (+4 more)

### Community 75 - "Test Suite: Ai Summary Quality"
Cohesion: 0.11
Nodes (5): __getattr__(), generate_system_knowledge_answer(), get_system_knowledge_summary(), is_system_info_intent(), sample_documents()

### Community 76 - "FeedbackStatus"
Cohesion: 0.16
Nodes (11): Feedback, FeedbackStatus, FeedbackTopic, test_admin_feedbacks_rbac_blocks_guest_and_non_admin(), test_admin_get_feedback_detail_and_not_found(), test_admin_list_feedbacks_pagination_search_and_filters(), test_admin_update_feedback_status_notes_and_field_guardrails(), test_submit_feedback_authenticated_user_links_user_id() (+3 more)

### Community 77 - "test_upload_security.py"
Cohesion: 0.14
Nodes (10): make_valid_pdf_bytes(), test_download_export_filename_path_traversal_sanitized(), test_unit_validate_raw_pdf_content(), test_upload_accepts_multi_dot_valid_filenames(), test_upload_rejects_double_extensions(), test_upload_rejects_encrypted_pdf_without_500(), test_upload_rejects_invalid_content_type(), test_upload_rejects_non_pdf_extensions() (+2 more)

### Community 78 - "upload.js"
Cohesion: 0.20
Nodes (18): addFilesToBatchQueue(), batchQueue, clearBatchQueue(), escapeHtml(), formatFileSize(), getCurrentUserLimits(), initDropzone(), handleFile() (+10 more)

### Community 79 - "Processing History & Audit Records"
Cohesion: 0.15
Nodes (3): ProcessingHistoryUpdate, sanitize_error_message(), test_schema_sanitizes_error_message()

### Community 80 - "AIService"
Cohesion: 0.18
Nodes (3): AIService, TestGeminiLiveFallback, route_post()

### Community 82 - "Test Suite: Batch Zip"
Cohesion: 0.16
Nodes (8): test_batch_download_admin_can_download_any_job(), test_batch_download_anti_idor_forbidden(), test_batch_download_duplicate_ids_returns_400(), test_batch_download_empty_payload_returns_400(), test_batch_download_incomplete_job_returns_400(), test_batch_download_nonexistent_job_returns_404(), test_batch_download_success_and_deduplication(), test_batch_download_unauthenticated_returns_401()

### Community 83 - "AI Copilot & Document QA"
Cohesion: 0.14
Nodes (8): chat_copilot(), summarize_document(), ChatRequest, ChatResponseData, ChatTurn, SummarizeResponseData, _run_coro(), test_ai_summary_and_copilot_quota_enforcement_across_tiers()

### Community 84 - "Api Documents"
Cohesion: 0.12
Nodes (5): delete_document(), download_document_file(), get_document_details(), _serialize_document_with_status(), DocumentResponse

### Community 85 - "Test Suite: Size Page Limits"
Cohesion: 0.12
Nodes (7): test_matrix_auth_and_role_spoofing(), test_matrix_idor_and_document_ownership(), test_matrix_path_traversal_protection(), test_matrix_role_and_page_limits_async_job_endpoint(), test_matrix_role_and_page_limits_policy(), test_matrix_role_and_page_limits_sync_endpoint(), test_matrix_upload_validation()

### Community 86 - "test_frontend_page_translation.js"
Cohesion: 0.14
Nodes (16): assert, createMockWorkspaceEnv(), makeEl(), sandbox, fs, htmlContent, i18nJs, path (+8 more)

### Community 87 - "test_frontend_url_route_guard.js"
Cohesion: 0.14
Nodes (8): assert, ClassList, createEnvironment(), fs, MockElement, path, sidebarSource, vm

### Community 88 - "updates"
Cohesion: 0.11
Nodes (17): prefix, patterns, github-actions, python-dependencies, patterns, day, interval, time (+9 more)

### Community 90 - "Tests Benchmark Runner"
Cohesion: 0.18
Nodes (3): BenchmarkRunner, DocumentBenchmarkReport, TestBenchmarkExecution

### Community 91 - "Tests Conftest"
Cohesion: 0.15
Nodes (9): create_corrupted_pdf_bytes(), create_empty_pdf_bytes(), create_fake_pdf_bytes(), create_test_user_with_role(), IdorOwnershipTestCase, PageLimitTestCase, PathTraversalTestCase, SizeLimitTestCase (+1 more)

### Community 92 - "Services Storage Service"
Cohesion: 0.12
Nodes (7): test_client_supplied_role_and_user_id_tampering_is_ignored(), test_cross_tenant_document_and_history_isolation_e2e(), test_endpoint_consistency_between_sync_and_async_jobs(), test_free_and_pro_users_cannot_access_admin_endpoints(), test_optional_auth_endpoints_never_downgrade_invalid_token_to_guest(), test_path_traversal_attempts_in_file_access_blocked(), test_tampered_and_expired_tokens_rejected_with_401()

### Community 93 - "Test Suite: Frontend Export"
Cohesion: 0.12
Nodes (12): assert, createWelcomeAuthRuntimeEnv(), createWelcomeFeedbackEnv(), cssContent, cssPath, fs, htmlContent, htmlPath (+4 more)

### Community 94 - "Database Migration (Create Processing Hi)"
Cohesion: 0.23
Nodes (7): _cleanup_migration_ownership(), downgrade(), _ensure_prerequisite_tables(), _get_migration_ownership(), _record_migration_ownership(), upgrade(), _verify_and_reconcile_existing_table()

### Community 95 - "test_dark_theme.py"
Cohesion: 0.12
Nodes (7): test_css_files_dark_theme_definitions(), test_html_fouc_preloader_and_toggle_buttons(), test_i18n_theme_keys_parity(), test_no_em_en_dash_in_theme_assets(), test_pdf_canvas_preserves_white_paper(), test_style_css_slate_tokens(), test_theme_js_exists_and_valid()

### Community 96 - "test_frontend_batch_processor.js"
Cohesion: 0.12
Nodes (12): appJsCode, assert, batchProcessorJsCode, createTestEnvironment(), fs, htmlContent, htmlPath, layoutCssCode (+4 more)

### Community 98 - "test_frontend_batch_queue.js"
Cohesion: 0.13
Nodes (11): appJsCode, assert, createUploadHarness(), fs, htmlContent, htmlPath, layoutCssCode, path (+3 more)

### Community 99 - "test_frontend_export.js"
Cohesion: 0.14
Nodes (8): assert, createEnvironment(), fs, htmlSource, MockStorage, path, vm, workspaceSource

### Community 106 - "ai_summary.js"
Cohesion: 0.34
Nodes (13): closeAiProModal(), escapeHtml(), formatStyleLabel(), getAuthToken(), getStoredUser(), handleCopySummary(), handleExecuteAiSummary(), handleToggleAiSummaryCard() (+5 more)

### Community 107 - "Test Suite: Frontend Page Selection"
Cohesion: 0.14
Nodes (10): assert, createTestHarness(), fs, htmlContent, htmlPath, layoutCssCode, path, uploadJsCode (+2 more)

### Community 108 - "Test Suite: Ai Citations"
Cohesion: 0.15
Nodes (3): TestAIAntiHallucinationFakeEntities, TestAIAntiHallucinationOutOfDomain, TestAIAntiPromptInjection

### Community 109 - "_make_pdf()"
Cohesion: 0.17
Nodes (5): _make_pdf(), test_concurrent_background_job_submissions(), test_large_file_oversized_bytes_fast_rejection(), test_large_file_page_limit_fast_rejection(), test_translate_button_authorized_for_all_users_and_guests()

### Community 110 - "test_frontend_routing_and_navigation.js"
Cohesion: 0.15
Nodes (11): assert, frontendVercelPath, fs, indexHtml, indexHtmlPath, path, rootVercelPath, welcomeHtml (+3 more)

### Community 111 - "PDF Parsing & Layout Analysis"
Cohesion: 0.20
Nodes (9): assert, createMockDOM(), createMockPdfDocument(), fs, htmlContent, htmlPath, path, pdfPreviewJsCode (+1 more)

### Community 112 - "Test Suite: Frontend Split View"
Cohesion: 0.17
Nodes (9): assert, fs, htmlContent, htmlPath, path, setupMockDOM(), makeEl(), workspaceCssCode (+1 more)

### Community 113 - "Tests Verify I18N Parity"
Cohesion: 0.17
Nodes (10): content, enKeys, enMatch, enSet, fs, missingInEn, missingInVi, viKeys (+2 more)

### Community 114 - "Translation & Chunking Pipeline"
Cohesion: 0.27
Nodes (5): export_to_csv(), fetch_all_issues(), main(), parse_description(), extract_text()

### Community 130 - "Async Job & PDF Ingestion"
Cohesion: 0.25
Nodes (7): test_download_bilingual_empty_original_content(), test_download_bilingual_empty_translated_content(), test_download_empty_content_original(), test_download_empty_content_summary(), test_download_empty_content_translated(), test_submit_feedback_default_status_pending_for_all_valid_topics(), test_submit_feedback_invalid_payload()

### Community 131 - "Core Database"
Cohesion: 0.29
Nodes (4): check_db_connection(), health_check(), root(), test_database_connection()

### Community 139 - "vercel"
Cohesion: 0.29
Nodes (6): cleanUrls, headers, redirects, rewrites, $schema, trailingSlash

### Community 140 - "PDF Parsing & Layout Analysis"
Cohesion: 0.29
Nodes (6): Epic Ai Assistant, Epic Auth Billing, Epic Ocr Processing, Epic Pdf Engine, Epic Qa Testing, Epic Translation

### Community 141 - "vercel.json"
Cohesion: 0.29
Nodes (6): cleanUrls, headers, redirects, rewrites, $schema, trailingSlash

### Community 159 - "Documentation: Readme"
Cohesion: 0.40
Nodes (3): Free Tier Plan Limits, Pro VIP Annual Subscription Plan, Pro VIP Monthly Subscription Plan

## Knowledge Gaps
- **22 isolated node(s):** `Epic Ai Assistant`, `Epic Auth Billing`, `Epic Ocr Processing`, `Epic Pdf Engine`, `Epic Qa Testing` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2247 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **130 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `User` connect `Test Suite: Permissions` to `Test Suite: Document Access Control`, `Processing History & Audit Records`, `Authentication & User Management`, `Services Admin Service`, `Processing History & Audit Records`, `Test Suite: Background Jobs Api`, `Async Job & PDF Ingestion`, `Test Suite: Avatar Schema`, `Processing History & Audit Records`, `Processing History & Audit Records`, `Async Job & PDF Ingestion`, `Test Suite: Docx Export`, `auth_users()`, `Authentication & User Management`, `Authentication & User Management`, `Authentication & User Management`, `PDF Parsing & Layout Analysis`, `Services Storage Service`, `Test Suite: Avatar Schema`, `Authentication & User Management`, `Test Suite: Page Selection`, `Test Suite: Document Access Control`, `Services Storage Service`, `.normalise_email()`, `test_page_translation_persistence_api.py`, `test_api_process.py`, `Async Job & PDF Ingestion`, `Test Suite: Files Lost And`, `AI Copilot & Document QA`, `Api Documents`, `Tests Conftest`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Are the 165 inferred relationships involving `UserRole` (e.g. with `approve_transaction()` and `get_feedback_detail()`) actually correct?**
  _`UserRole` has 165 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Epic Ai Assistant`, `Epic Auth Billing`, `Epic Ocr Processing` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Test Suite: Document Access Control` be split into smaller, more focused modules?**
  _Cohesion score 0.02021522373540856 - nodes in this community are weakly interconnected._
- **Why does `UserRole` connect `Services Admin Service` to `Test Suite: Document Access Control`, `Processing History & Audit Records`, `Authentication & User Management`, `Test Suite: Permissions`, `CaseInsensitiveEnum`, `Processing History & Audit Records`, `Test Suite: Background Jobs Api`, `Test Suite: Avatar Schema`, `Processing History & Audit Records`, `Processing History & Audit Records`, `Async Job & PDF Ingestion`, `Test Suite: Docx Export`, `auth_users()`, `Tests Conftest`, `Authentication & User Management`, `Authentication & User Management`, `Authentication & User Management`, `PDF Parsing & Layout Analysis`, `Services Storage Service`, `Test Suite: Avatar Schema`, `Test Suite: Avatar Schema`, `Authentication & User Management`, `Test Suite: Page Selection`, `Test Suite: Document Access Control`, `Services Storage Service`, `test_page_translation_persistence_api.py`, `test_api_process.py`, `Async Job & PDF Ingestion`, `Test Suite: Files Lost And`, `Test Suite: Batch Zip`, `AI Copilot & Document QA`, `Api Documents`, `Tests Conftest`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **Are the 90 inferred relationships involving `User` (e.g. with `approve_transaction()` and `get_feedback_detail()`) actually correct?**
  _`User` has 90 INFERRED edges - model-reasoned connections that need verification._
- **Should `Processing History & Audit Records` be split into smaller, more focused modules?**
  _Cohesion score 0.01987017670393076 - nodes in this community are weakly interconnected._