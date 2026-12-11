/**
 * Calendar months raw tracker points are kept before the daily retention task deletes them.
 * Shared by the server task and the GPS history explanation so both always state the same rule.
 * Job zone visits and their crew rows are kept permanently: payroll and attendance read only those,
 * so removing old route points never changes pay.
 */
export const gpsPositionRetentionMonths = 6
