// - getPendingVerification
// - verifyApplication
// - getMyApprovalTasks
// - getApprovalTask
// - approveApplication
// - rejectApplication


// approveApplication and rejectApplication process the configured approval stages.

// After each decision, the controller should:
// 1. Record the decision.
// 2. Update the corresponding task.
// 3. Update the application state.
// 4. Activate the next task if appropriate.
// 5. If all approval stages are complete, set the application to APPROVED.