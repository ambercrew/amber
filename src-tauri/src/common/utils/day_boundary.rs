use chrono::{DateTime, Days, Duration, Local, NaiveDate, NaiveTime, TimeZone, Utc};

/// The user's current calendar day.
pub fn today() -> NaiveDate {
    Local::now().date_naive()
}

/// Today's local midnight in UTC, anchoring reading intervals so they come out the same whatever time
/// the user studies.
pub fn start_of_today_utc() -> DateTime<Utc> {
    start_of_day_utc(today())
}

/// When something scheduled `days` from today is due: from the start of its day, so it shows up for all of
/// it, or under a day at that time. Counted in calendar days, as a clock change makes one 23 or 25 hours.
pub fn due_in_days(days: f32) -> DateTime<Utc> {
    if days < 1.0 {
        return start_of_today_utc()
            + Duration::seconds((f64::from(days) * 86_400.0).round() as i64);
    }
    start_of_day_utc(today() + Days::new(days as u64))
}

/// The local calendar day `time` falls on.
pub fn local_date(time: DateTime<Utc>) -> NaiveDate {
    time.with_timezone(&Local).date_naive()
}

/// Local midnight of the day `due` falls on, so a card due that day shows up for all of it.
pub fn start_of_due_day(due: DateTime<Utc>) -> DateTime<Utc> {
    start_of_day_utc(local_date(due))
}

/// Local midnight of `date`, in UTC; when a DST jump skips midnight, the first
/// valid local time after it.
pub fn start_of_day_utc(date: NaiveDate) -> DateTime<Utc> {
    let midnight = date.and_time(NaiveTime::MIN);
    Local
        .from_local_datetime(&midnight)
        .earliest()
        .or_else(|| {
            Local
                .from_local_datetime(&(midnight + Duration::hours(1)))
                .earliest()
        })
        .map_or_else(|| midnight.and_utc(), |start| start.with_timezone(&Utc))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn due_in_days_fractional_days_returns_the_start_of_the_day() {
        // Arrange & Act

        let actual = [1.0, 1.44, 10.9].map(due_in_days);

        // Assert

        let expected = [1, 1, 10].map(|days| start_of_day_utc(today() + Days::new(days)));
        assert_eq!(expected, actual);
    }

    #[test]
    fn due_in_days_under_a_day_returns_a_time_today() {
        // Arrange & Act

        let actual = [0.0, 0.25].map(due_in_days);

        // Assert

        let start = start_of_today_utc();
        assert_eq!([start, start + Duration::hours(6)], actual);
    }

    #[test]
    fn due_in_days_every_day_of_a_year_falls_on_that_day() {
        // Arrange

        // Whole hours would land a day early or late past a clock change.
        let days = 1..=366;

        // Act

        let actual: Vec<NaiveDate> = days
            .clone()
            .map(|days| local_date(due_in_days(days as f32)))
            .collect();

        // Assert

        let expected: Vec<NaiveDate> = days.map(|days| today() + Days::new(days)).collect();
        assert_eq!(expected, actual);
    }

    #[test]
    fn start_of_due_day_afternoon_due_returns_that_days_midnight() {
        // Arrange

        let date = NaiveDate::from_ymd_opt(2026, 3, 14).unwrap();
        let afternoon = Local
            .from_local_datetime(&date.and_hms_opt(15, 30, 0).unwrap())
            .unwrap()
            .with_timezone(&Utc);

        // Act

        let start = start_of_due_day(afternoon);

        // Assert

        assert_eq!(start_of_day_utc(date), start);
        assert_eq!(date, local_date(start));
    }
}
