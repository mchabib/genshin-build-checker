import Foundation

/// Sisi native dari ios/web/shims/{fs,bridge}.ts.
/// File: 2 lapis — folder tulis (Application Support/gbc-fs) dulu, lalu data bawaan bundle (folder "Data").
/// HTTP: URLSession (tanpa batasan CORS), dibatasi ke host yang memang dipakai backend.
enum Bridge {
    private static let fm = FileManager.default
    private static let bundleRoot: URL = Bundle.main.resourceURL!.appendingPathComponent("Data", isDirectory: true)
    private static let writableRoot: URL = {
        let base = (try? fm.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true))
            ?? fm.temporaryDirectory
        let dir = base.appendingPathComponent("gbc-fs", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    private static let allowedHosts: Set<String> = ["enka.network", "raw.githubusercontent.com"]

    private static func err(_ code: String, _ msg: String) -> [String: Any] { ["error": msg, "code": code] }
    private static var enoent: [String: Any] { err("ENOENT", "no such file or directory") }

    /// "/scrape-data/Buffs/x.json" -> "scrape-data/Buffs/x.json"; tolak "..".
    private static func relative(_ path: String) -> String? {
        let parts = path.split(separator: "/").map(String.init).filter { !$0.isEmpty && $0 != "." }
        if parts.contains("..") { return nil }
        return parts.joined(separator: "/")
    }

    static func fs(_ op: String, _ body: [String: Any]) -> [String: Any] {
        guard let raw = body["path"] as? String, let rel = relative(raw) else { return err("EINVAL", "path tidak valid") }
        let w = writableRoot.appendingPathComponent(rel)
        let b = bundleRoot.appendingPathComponent(rel)

        switch op {
        case "read":
            for url in [w, b] {
                if let data = fm.contents(atPath: url.path) {
                    return ["data": String(decoding: data, as: UTF8.self)]
                }
            }
            return enoent

        case "stat":
            for url in [w, b] {
                if let attrs = try? fm.attributesOfItem(atPath: url.path) {
                    let mtime = (attrs[.modificationDate] as? Date) ?? Date()
                    let isDir = (attrs[.type] as? FileAttributeType) == .typeDirectory
                    let size = (attrs[.size] as? NSNumber)?.doubleValue ?? 0
                    return ["mtimeMs": mtime.timeIntervalSince1970 * 1000, "size": size, "isDir": isDir]
                }
            }
            return enoent

        case "readdir":
            var names = Set<String>()
            var found = false
            for url in [w, b] {
                if let items = try? fm.contentsOfDirectory(atPath: url.path) {
                    found = true
                    names.formUnion(items)
                }
            }
            return found ? ["entries": names.sorted()] : enoent

        case "write":
            guard let text = body["data"] as? String else { return err("EINVAL", "data kosong") }
            do {
                try fm.createDirectory(at: w.deletingLastPathComponent(), withIntermediateDirectories: true)
                try Data(text.utf8).write(to: w, options: .atomic)
                return ["ok": true]
            } catch {
                return err("EIO", error.localizedDescription)
            }

        case "mkdir":
            do {
                try fm.createDirectory(at: w, withIntermediateDirectories: true)
                return ["ok": true]
            } catch {
                return err("EIO", error.localizedDescription)
            }

        case "rename":
            guard let toRaw = body["to"] as? String, let toRel = relative(toRaw) else { return err("EINVAL", "tujuan tidak valid") }
            let dest = writableRoot.appendingPathComponent(toRel)
            guard fm.fileExists(atPath: w.path) else { return enoent }
            do {
                try fm.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
                if fm.fileExists(atPath: dest.path) { try fm.removeItem(at: dest) }
                try fm.moveItem(at: w, to: dest)
                return ["ok": true]
            } catch {
                return err("EIO", error.localizedDescription)
            }

        case "rm":
            if fm.fileExists(atPath: w.path) {
                do { try fm.removeItem(at: w) } catch { return err("EIO", error.localizedDescription) }
                return ["ok": true]
            }
            return (body["force"] as? Bool) == true ? ["ok": true] : enoent

        default:
            return err("EINVAL", "op tidak dikenal: \(op)")
        }
    }

    static func http(_ body: [String: Any]) async -> [String: Any] {
        guard let s = body["url"] as? String, let url = URL(string: s),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = url.host?.lowercased(), allowedHosts.contains(host)
        else {
            return ["status": 0, "error": "URL tidak diizinkan"]
        }
        var req = URLRequest(url: url, timeoutInterval: 30)
        req.httpMethod = (body["method"] as? String) ?? "GET"
        if let headers = body["headers"] as? [String: Any] {
            for (k, v) in headers { req.setValue("\(v)", forHTTPHeaderField: k) }
        }
        if let text = body["body"] as? String, req.httpMethod != "GET" {
            req.httpBody = Data(text.utf8)
        }
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            let http = resp as? HTTPURLResponse
            var headers: [String: String] = [:]
            for (k, v) in http?.allHeaderFields ?? [:] {
                headers["\(k)".lowercased()] = "\(v)"
            }
            return ["status": http?.statusCode ?? 0, "headers": headers, "body": String(decoding: data, as: UTF8.self)]
        } catch {
            return ["status": 0, "error": error.localizedDescription]
        }
    }
}
