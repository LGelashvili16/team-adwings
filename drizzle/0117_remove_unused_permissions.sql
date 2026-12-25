-- These permissions no longer exist in the application, which denies every permission of an account
-- whose stored exceptions name an unknown one. Remove them and keep all other exceptions.
UPDATE "user"
SET permission_overrides = jsonb_set(
  jsonb_set(permission_overrides, '{allow}', (permission_overrides->'allow') - ARRAY['schedule.manage', 'employees.read', 'reports.read', 'invitations.manage', 'approvals.configure', 'locations.manage', 'integrations.manage', 'audit.read']),
  '{deny}', (permission_overrides->'deny') - ARRAY['schedule.manage', 'employees.read', 'reports.read', 'invitations.manage', 'approvals.configure', 'locations.manage', 'integrations.manage', 'audit.read']
)
WHERE jsonb_typeof(permission_overrides->'allow') = 'array'
  AND jsonb_typeof(permission_overrides->'deny') = 'array'
  AND ((permission_overrides->'allow') ?| ARRAY['schedule.manage', 'employees.read', 'reports.read', 'invitations.manage', 'approvals.configure', 'locations.manage', 'integrations.manage', 'audit.read']
    OR (permission_overrides->'deny') ?| ARRAY['schedule.manage', 'employees.read', 'reports.read', 'invitations.manage', 'approvals.configure', 'locations.manage', 'integrations.manage', 'audit.read']);
