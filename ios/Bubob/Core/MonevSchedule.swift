import Foundation

/// Monev schedule mirrored from desktop/shared/monevSchedule.ts.
enum MonevDayStatus: Equatable {
    case helperOffline
    case submitted
    case dayOff
    case pending
    case due
}

enum MonevSchedule {
    private static let fixedHolidays: [String: String] = [
        "01-01": "Tahun Baru Masehi",
        "05-01": "Hari Buruh Internasional",
        "06-01": "Hari Lahir Pancasila",
        "08-17": "Hari Kemerdekaan RI",
        "12-25": "Hari Raya Natal",
    ]

    private static let nationalHolidays: [String: String] = [
        "2026-01-16": "Isra Mikraj Nabi Muhammad SAW",
        "2026-02-17": "Tahun Baru Imlek 2577",
        "2026-03-19": "Hari Suci Nyepi 1948",
        "2026-03-21": "Hari Raya Idul Fitri 1447 H",
        "2026-03-22": "Hari Raya Idul Fitri 1447 H",
        "2026-04-03": "Wafat Yesus Kristus",
        "2026-04-05": "Hari Paskah",
        "2026-05-14": "Kenaikan Yesus Kristus",
        "2026-05-27": "Hari Raya Idul Adha 1447 H",
        "2026-05-31": "Hari Raya Waisak 2570",
        "2026-06-16": "Tahun Baru Islam 1448 H",
        "2026-08-25": "Maulid Nabi Muhammad SAW",
        "2027-01-05": "Isra Mikraj Nabi Muhammad SAW",
        "2027-02-06": "Tahun Baru Imlek 2578",
        "2027-03-09": "Hari Suci Nyepi 1949",
        "2027-03-10": "Hari Raya Idul Fitri 1448 H",
        "2027-03-11": "Hari Raya Idul Fitri 1448 H",
        "2027-03-26": "Wafat Yesus Kristus",
        "2027-03-28": "Hari Paskah",
        "2027-05-06": "Kenaikan Yesus Kristus",
        "2027-05-16": "Hari Raya Idul Adha 1448 H",
        "2027-05-20": "Hari Raya Waisak 2571",
        "2027-06-06": "Tahun Baru Islam 1449 H",
        "2027-08-15": "Maulid Nabi Muhammad SAW",
    ]

    static func holidayName(for date: Date) -> String? {
        let cal = Calendar.current
        let y = cal.component(.year, from: date)
        let m = cal.component(.month, from: date)
        let d = cal.component(.day, from: date)
        let md = String(format: "%02d-%02d", m, d)
        let ymd = String(format: "%04d-%@", y, md)
        return nationalHolidays[ymd] ?? fixedHolidays[md]
    }

    static func isWorkingDay(_ date: Date) -> Bool {
        let wd = Calendar.current.component(.weekday, from: date) // 1 = Sun, 7 = Sat
        return wd != 1 && wd != 7 && holidayName(for: date) == nil
    }

    static func reminderStartMinute(_ monev: MonevBridgeState) -> Int {
        let floorMin = 17 * 60
        let parts = monev.todayReminderTime.trimmingCharacters(in: .whitespaces).split(separator: ":")
        if parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]) {
            return max(floorMin, h * 60 + m)
        }
        return floorMin
    }

    static func dayStatus(_ monev: MonevBridgeState, now: Date = Date()) -> MonevDayStatus {
        if monev.submittedToday { return .submitted }
        if !monev.connected { return .helperOffline }
        if !isWorkingDay(now) { return .dayOff }
        let cal = Calendar.current
        let nowMin = cal.component(.hour, from: now) * 60 + cal.component(.minute, from: now)
        return nowMin >= reminderStartMinute(monev) ? .due : .pending
    }
}
