import Foundation
import Testing

/// How many made-up cases a stress test runs, and from which seed. A plain
/// `swift test` runs the same few every time, so a failure is never a
/// surprise in someone else's change; `bun stress` runs thousands from a
/// new place each time (docs/agents/stress-tests.md).
enum StressRun {
  static let environment = ProcessInfo.processInfo.environment
  /// Replays one case alone, as a failure prints it.
  static let only = environment["STRESS_SEED"].flatMap { UInt64($0) }
  static let first = environment["STRESS_FROM"].flatMap { UInt64($0) } ?? 1

  static func seeds(_ usual: Int) -> [UInt64] {
    if let only { return [only] }
    let count = environment["STRESS_CASES"].flatMap { Int($0) } ?? usual
    return (0..<UInt64(max(0, count))).map { first &+ $0 }
  }

  /// Runs `check` for every seed, over the machine's cores, and reports
  /// each broken rule once: with the smallest seed that broke it and how
  /// many did, in place of a line for each of a thousand cases.
  static func run(
    _ usual: Int, _ name: String, check: @escaping @Sendable (UInt64) async -> [Broken]
  ) async {
    let seeds = seeds(usual)
    let workers = min(seeds.count, max(1, ProcessInfo.processInfo.activeProcessorCount))
    var found: [String: (count: Int, seed: UInt64, detail: String)] = [:]
    await withTaskGroup(of: [(UInt64, Broken)].self) { group in
      for worker in 0..<workers {
        group.addTask {
          var out: [(UInt64, Broken)] = []
          for index in stride(from: worker, to: seeds.count, by: workers) {
            // One line a rule a seed: a case that breaks a rule at every
            // minute of the day is one case.
            var seen: Set<String> = []
            for broken in await check(seeds[index]) where seen.insert(broken.rule).inserted {
              out.append((seeds[index], broken))
            }
          }
          return out
        }
      }
      for await part in group {
        for (seed, broken) in part {
          let old = found[broken.rule]
          let first = old.map { seed < $0.seed } ?? true
          found[broken.rule] = (
            (old?.count ?? 0) + 1, first ? seed : old!.seed, first ? broken.detail : old!.detail
          )
        }
      }
    }
    for (rule, hit) in found.sorted(by: { $0.key < $1.key }) {
      Issue.record(
        """
        \(name): \(rule)
        \(hit.count) of \(seeds.count) cases. The first, STRESS_SEED=\(hit.seed):
        \(hit.detail)
        """)
    }
  }
}

/// A rule a made-up case broke.
struct Broken: Sendable {
  var rule: String
  var detail: String
}

/// SplitMix64: the same seed gives the same case on every machine.
struct SeededRandom: RandomNumberGenerator, Sendable {
  private var state: UInt64

  /// The seed is mixed first: used as it is, seed 2 would be seed 1 a step on.
  init(_ seed: UInt64) { state = Self.mixed(seed &+ 0x1234_5678) }

  mutating func next() -> UInt64 {
    state &+= 0x9E37_79B9_7F4A_7C15
    return Self.mixed(state)
  }

  private static func mixed(_ value: UInt64) -> UInt64 {
    var z = value
    z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
    z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
    return z ^ (z >> 31)
  }

  mutating func chance(_ share: Double) -> Bool { Double.random(in: 0..<1, using: &self) < share }
  mutating func int(_ range: ClosedRange<Int>) -> Int { Int.random(in: range, using: &self) }
  mutating func double(_ range: ClosedRange<Double>) -> Double { Double.random(in: range, using: &self) }
  mutating func pick<T>(_ items: [T]) -> T { items[int(0...(items.count - 1))] }
  /// Around zero, mostly within `spread`, now and then far past it.
  mutating func wobble(_ spread: Double) -> Double {
    (double(-1...1) + double(-1...1)) * spread * (chance(0.05) ? 4 : 1)
  }
}
