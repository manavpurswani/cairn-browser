import Foundation

/// Parsed JSON, read loosely. Cairn's files are checked field by field (a bad field falls back,
/// it doesn't fail the whole file), which `Codable` can't express, so the readers walk this.
public enum JSON: Equatable, Sendable {
    case object([String: JSON])
    case array([JSON])
    case string(String)
    case number(Double)
    case bool(Bool)
    case null

    /// nil when the bytes aren't JSON at all.
    public static func parse(_ data: Data) -> JSON? {
        guard let any = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]) else { return nil }
        return JSON(any: any)
    }

    init(any: Any) {
        switch any {
        case let d as [String: Any]: self = .object(d.mapValues(JSON.init(any:)))
        case let a as [Any]: self = .array(a.map(JSON.init(any:)))
        case let s as String: self = .string(s)
        case let n as NSNumber:
            // JSONSerialization gives booleans as NSNumber too; only CFBoolean is a real true/false.
            self = CFGetTypeID(n) == CFBooleanGetTypeID() ? .bool(n.boolValue) : .number(n.doubleValue)
        default: self = .null
        }
    }

    public subscript(key: String) -> JSON? {
        if case let .object(o) = self { return o[key] }
        return nil
    }

    /// A dotted path, like "theme.accent".
    public subscript(path path: String) -> JSON? {
        path.split(separator: ".").reduce(Optional(self)) { $0?[String($1)] }
    }

    public var object: [String: JSON]? { if case let .object(o) = self { return o }; return nil }
    public var array: [JSON]? { if case let .array(a) = self { return a }; return nil }
    public var string: String? { if case let .string(s) = self { return s }; return nil }
    public var number: Double? { if case let .number(n) = self { return n }; return nil }
    public var bool: Bool? { if case let .bool(b) = self { return b }; return nil }
}

public extension String {
    /// JavaScript's `slice(0, n)`: cut by UTF-16 units, so names match the Mac's to the letter.
    func jsPrefix(_ n: Int) -> String {
        let units = Array(utf16.prefix(n))
        return String(decoding: units, as: UTF16.self)
    }

    func matches(_ pattern: String, caseInsensitive: Bool = false) -> Bool {
        guard let re = try? NSRegularExpression(pattern: pattern, options: caseInsensitive ? [.caseInsensitive] : []) else { return false }
        return re.firstMatch(in: self, range: NSRange(startIndex..., in: self)) != nil
    }

    /// JavaScript's `trim()`.
    var jsTrimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
