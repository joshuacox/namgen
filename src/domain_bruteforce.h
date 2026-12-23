#ifndef NAMGEN_DOMAIN_BRUTEFORCE_H
#define NAMGEN_DOMAIN_BRUTEFORCE_H

#include <cstddef>
#include <random>
#include <string>
#include <vector>

namespace namgen {

struct BruteforceOptions {
    int minLen = 2;
    int maxLen = 5;
    std::string tld = "com";
    std::size_t maxResults = 0;  // 0 = unlimited
    std::size_t maxProbes = 0;   // 0 = unlimited
    int threads = 8;
    int throttle = 0;            // sleep after N probes per cycle (0 = disabled)
    int sleepMs = 0;             // milliseconds to sleep when throttle triggers
    int timeoutMs = 1200;        // DNS / WHOIS socket timeout
    bool includeHyphens = false;
    bool pronounceableOnly = false;
    bool randomSample = false;
    bool skipWhois = false;
    bool verbose = false;
    std::string startFrom;
    std::string logFile;
};

struct BruteforceHit {
    std::string label;
    std::string domain;
    std::string tld;
};

std::vector<BruteforceHit> bruteforceDomains(const BruteforceOptions& opts, std::mt19937& rng);

} // namespace namgen

#endif // NAMGEN_DOMAIN_BRUTEFORCE_H
