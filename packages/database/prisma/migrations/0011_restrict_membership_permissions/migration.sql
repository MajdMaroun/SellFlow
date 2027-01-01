-- Membership deletion is not currently supported by the API.
-- Remove the unnecessary application permission.
REVOKE DELETE ON memberships FROM sellflow_app;