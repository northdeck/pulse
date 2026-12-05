export const defaultAvailabilityTargetPercent = 99.9;

export function getAvailabilityTargetPercent(
  configuredValue = process.env.AVAILABILITY_TARGET_PERCENT
) {
  if (configuredValue === undefined || configuredValue.trim() === "") {
    return defaultAvailabilityTargetPercent;
  }

  const target = Number(configuredValue);
  if (!Number.isFinite(target) || target < 0 || target > 100) {
    throw new Error("AVAILABILITY_TARGET_PERCENT must be a number from 0 to 100.");
  }
  return target;
}
