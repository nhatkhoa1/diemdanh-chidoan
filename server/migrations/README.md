# Public attendance migration

Back up the MySQL database before applying these migrations, in order:
`20261228_ip_checkin_optional_headcount.sql`, then
`20261229_add_dac_thu_activity_type.sql`, then
`20261229_admin_attendance_and_makeup_queue.sql`, then
`20261229_add_data_blocks.sql`, then
`20261229_device_lock_and_cheat_alerts.sql`. Apply them to the database used
by the app before deploying this code. The app does not run migrations
automatically. `20261228_makeup_approval_undo.sql` is retained for databases
that already used the previous per-activity make-up flow; this version does not
require it.

The public check-in flow stores an activity-scoped HMAC of the client IP, not
the raw address, and rejects another branch using the same IP in the same
activity. Shared venue Wi-Fi or carrier NAT can make legitimate users share an
IP and be rejected, so this policy can produce false positives. IP-lock data
is removed when an admin deletes the associated activity. The migration also
makes the attendance headcount nullable for the optional public form.

The activity-type migration adds `dac_thu` while preserving existing `rieng`
activities. The three leaderboards remain separate: `chung` keeps its fixed
scoring, `rieng` keeps its existing +2/-2 scoring, and `dac_thu` uses the
positive per-activity attendance score with no absence deduction. Users can
use a separate public queue to request a make-up activity.

The admin attendance/queue migration stores admin-recorded attendance for a
branch that participated without a phone, separately from photo/GPS check-in
records. Admins can undo that record without changing other attendance data.
It also adds one active public make-up registration per branch. The public
lookup asks the user to confirm the branch before registering. Admin activity
creation highlights waiting registrations in yellow and sorts them first;
selected branches are assigned to that activity. A successful QR check-in or
admin-recorded attendance completes the registration, after which the branch
can register again.

The data-block migration adds `dan_cu` and `truong_hoc` scopes to branches and
activities. Existing rows default to `dan_cu`; the new school block starts
empty. Branch names and codes are unique within each block, while branch IDs
remain globally unique. Admin APIs require the selected block, and public
lookup and make-up registration must include it.

Address lookup appends Thành phố Huế when the query does not name Huế and does
not retry the query without that city context. This narrows address lookup; it
does not enforce a city-boundary geofence.

Do not deploy the updated code before applying all four required migrations:
submissions depend on the IP-lock table and nullable headcount column,
leaderboard filtering and special-activity creation depend on the added
activity type, and admin-recorded attendance/public make-up registration
depend on the tracking tables. Two-block data isolation depends on
`20261229_add_data_blocks.sql`.
