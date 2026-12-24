// - createApplication
// - getMyApplications
// - getAllApplications
// - getApplicationById

// - getApplicationHistory
// 1. Fetch the selected Document.
// 2. Check that it is active and not locked.
// 3. Validate submitted form data against its field configuration.
// 4. Resolve studentProfile sourced values from the logged-in student's profile.
// 5. Copy the configured workflow into workflowSnapshot.
// 6. Save the application with its delivery mode.
// 7. Create the initial verification task.
// 8. Create the remaining approval tasks as WAITING.
// 9. Lock the Document configuration after the first successful application.