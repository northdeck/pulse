# Availability calculation

The public status page uses the most recent 30 UTC calendar dates. Each
successful scheduled probe contributes one observation; a failed probe is a
non-operational observation.

- A service's daily availability is `operational checks / recorded checks`.
  Partial days use only checks actually recorded; there is no extrapolation to
  a full day.
- A date with no observations has no percentage (`null`), not 0%. Missing dates
  are excluded from the service's window calculation and are not treated as
  downtime.
- A service's window availability is calculated from the sum of its
  operational and recorded checks across the window. Thus dates with more
  recorded checks contribute proportionally within that service.
- Overall availability is the arithmetic mean of each observed service's
  window availability. Each service has equal weight regardless of check
  volume; services with no observations are excluded. If no service has
  observations, overall availability is unavailable.
- Category summaries use the same equal-service weighting for each date.

`AVAILABILITY_TARGET_PERCENT` configures the target for the status page and
must be a number from 0 to 100. It defaults to `99.9`. The page labels the
30-day measurement window and target; overall, service, category, and daily
periods below target are identified, with lower availability shown as a more
severe status.

These are observed probe ratios, not a guarantee of end-user experience.
Checks missed while the monitor is stopped or unable to run are absent rather
than counted as failures. Collection begins when the monitor first records
checks, daily values are UTC-bucketed, and data older than the 30-day window is
pruned. The displayed value does not extrapolate missing history or use a
time-weighted model.
