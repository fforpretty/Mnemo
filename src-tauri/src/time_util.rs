use std::time::{SystemTime, UNIX_EPOCH};

/// Returns a UTC timestamp as `YYYY-MM-DDTHH:MM:SSZ`.
pub fn utc_now_iso() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    format_unix_secs(secs)
}

fn format_unix_secs(secs: u64) -> String {
    const SECS_PER_DAY: u64 = 86_400;
    const DAYS_FROM_CIVIL_EPOCH_TO_UNIX: i64 = 719_468;

    let days = (secs / SECS_PER_DAY) as i64 + DAYS_FROM_CIVIL_EPOCH_TO_UNIX;
    let time_of_day = secs % SECS_PER_DAY;
    let hour = time_of_day / 3_600;
    let minute = (time_of_day % 3_600) / 60;
    let second = time_of_day % 60;

    let era = if days >= 0 {
        days
    } else {
        days - 146_096
    } / 146_097;
    let day_of_era = (days - era * 146_097) as u64;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = (year_of_era as i64) + era * 400;
    let day_of_year = day_of_era
        - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };

    format!(
        "{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z"
    )
}

#[cfg(test)]
mod tests {
    use super::format_unix_secs;

    #[test]
    fn formats_known_unix_epoch_day() {
        assert_eq!(format_unix_secs(0), "1970-01-01T00:00:00Z");
        assert_eq!(format_unix_secs(1_704_067_200), "2024-01-01T00:00:00Z");
    }
}
