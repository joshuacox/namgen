#include "domain_bruteforce.h"

#include <algorithm>
#include <atomic>
#include <cctype>
#include <chrono>
#include <csignal>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>
#include <thread>
#include <unordered_map>
#include <unordered_set>

#if !defined(_WIN32) && !defined(__EMSCRIPTEN__)
#include <arpa/inet.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <unistd.h>
#endif

namespace namgen {

namespace {

std::atomic<bool> g_stopRequested{false};

void handleBruteforceSignal(int) {
    g_stopRequested.store(true);
}

std::string toLowerCopy(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return s;
}

std::string normalizeTld(const std::string& raw) {
    std::string t = toLowerCopy(raw);
    while (!t.empty() && t.front() == '.') {
        t.erase(t.begin());
    }
    return t.empty() ? "com" : t;
}

bool isVowelChar(char c) {
    return c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u' || c == 'y';
}

bool isPronounceable(const std::string& label) {
    if (label.empty()) return false;
    bool hasVowel = false;
    int consecCons = 0;
    int consecVowel = 0;
    for (std::size_t i = 0; i < label.size(); ++i) {
        char c = label[i];
        if (c == '-') {
            consecCons = 0;
            consecVowel = 0;
            continue;
        }
        if (isVowelChar(c)) {
            hasVowel = true;
            consecVowel++;
            consecCons = 0;
        } else {
            consecCons++;
            consecVowel = 0;
        }
        if (consecCons >= 3 || consecVowel >= 3) return false;
    }
    if (!hasVowel) return false;
    if (label.size() >= 2 && label[0] == label[1] &&
        (label[0] == 'q' || label[0] == 'x' || label[0] == 'j' || label[0] == 'v' || label[0] == 'w')) {
        return false;
    }
    return true;
}

#if !defined(_WIN32) && !defined(__EMSCRIPTEN__)

const std::vector<std::string>& publicDnsResolvers() {
    static const std::vector<std::string> resolvers = {
        "1.1.1.1",
        "8.8.8.8",
        "9.9.9.9",
        "1.0.0.1",
        "8.8.4.4",
        "149.112.112.112",
        "208.67.222.222",
        "208.67.220.220",
        "4.2.2.1",
        "4.2.2.2",
    };
    return resolvers;
}

std::string whoisServerForTld(const std::string& tld) {
    static const std::unordered_map<std::string, std::string> map = {
        {"com", "whois.verisign-grs.com"},
        {"net", "whois.verisign-grs.com"},
        {"io", "whois.nic.io"},
        {"org", "whois.publicinterestregistry.org"},
        {"dev", "whois.nic.google"},
        {"app", "whois.nic.google"},
        {"ai", "whois.nic.ai"},
        {"gg", "whois.gg"},
        {"xyz", "whois.nic.xyz"},
        {"games", "whois.nic.games"},
    };
    auto it = map.find(tld);
    if (it != map.end()) return it->second;
    return "whois.nic." + tld;
}

std::vector<uint8_t> buildDnsQuery(const std::string& domain, uint16_t txId, uint16_t qtype) {
    std::vector<uint8_t> pkt;
    pkt.reserve(64);
    // Header (12 bytes)
    pkt.push_back(static_cast<uint8_t>((txId >> 8) & 0xFF));
    pkt.push_back(static_cast<uint8_t>(txId & 0xFF));
    pkt.push_back(0x01); // RD = 1
    pkt.push_back(0x00);
    pkt.push_back(0x00); pkt.push_back(0x01); // QDCOUNT = 1
    pkt.push_back(0x00); pkt.push_back(0x00); // ANCOUNT = 0
    pkt.push_back(0x00); pkt.push_back(0x00); // NSCOUNT = 0
    pkt.push_back(0x00); pkt.push_back(0x00); // ARCOUNT = 0

    // QNAME
    std::size_t start = 0;
    while (start < domain.size()) {
        std::size_t dot = domain.find('.', start);
        if (dot == std::string::npos) dot = domain.size();
        std::size_t len = dot - start;
        if (len == 0 || len > 63) break;
        pkt.push_back(static_cast<uint8_t>(len));
        for (std::size_t i = start; i < dot; ++i) {
            pkt.push_back(static_cast<uint8_t>(domain[i]));
        }
        start = dot + 1;
    }
    pkt.push_back(0x00);

    // QTYPE & QCLASS (IN = 1)
    pkt.push_back(static_cast<uint8_t>((qtype >> 8) & 0xFF));
    pkt.push_back(static_cast<uint8_t>(qtype & 0xFF));
    pkt.push_back(0x00);
    pkt.push_back(0x01);
    return pkt;
}

// Returns: 1 = potentially free (NXDOMAIN or NOERROR w/ 0 answers), 0 = taken/resolves, -1 = timeout/error
int queryDnsNsOnce(const std::string& domain, const std::string& resolverIp, uint16_t txId, int timeoutMs) {
    int sock = socket(AF_INET, SOCK_DGRAM, 0);
    if (sock < 0) return -1;

    struct sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(53);
    if (inet_pton(AF_INET, resolverIp.c_str(), &addr.sin_addr) != 1) {
        close(sock);
        return -1;
    }

    auto query = buildDnsQuery(domain, txId, 2 /* NS */);
    ssize_t sent = sendto(sock, query.data(), query.size(), 0,
                          reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr));
    if (sent < 0) {
        close(sock);
        return -1;
    }

    struct pollfd pfd{};
    pfd.fd = sock;
    pfd.events = POLLIN;
    int pr = poll(&pfd, 1, timeoutMs);
    if (pr <= 0 || !(pfd.revents & POLLIN)) {
        close(sock);
        return -1;
    }

    uint8_t buf[512];
    ssize_t recvd = recv(sock, buf, sizeof(buf), 0);
    close(sock);
    if (recvd < 12) return -1;

    uint16_t respId = static_cast<uint16_t>((buf[0] << 8) | buf[1]);
    if (respId != txId) return -1;

    int rcode = buf[3] & 0x0F;
    uint16_t ancount = static_cast<uint16_t>((buf[6] << 8) | buf[7]);
    uint16_t nscount = static_cast<uint16_t>((buf[8] << 8) | buf[9]);

    if (rcode == 3) return 1; // NXDOMAIN
    if (rcode == 0 && ancount == 0 && nscount == 0) return 1;
    if (rcode == 0 && (ancount > 0 || nscount > 0)) return 0;
    return -1;
}

bool resolveHostCached(const std::string& host, struct sockaddr_in& outAddr) {
    static std::mutex cacheMutex;
    static std::unordered_map<std::string, struct sockaddr_in> cache;
    {
        std::lock_guard<std::mutex> lock(cacheMutex);
        auto it = cache.find(host);
        if (it != cache.end()) {
            outAddr = it->second;
            return true;
        }
    }

    struct addrinfo hints{};
    hints.ai_family = AF_INET;
    hints.ai_socktype = SOCK_STREAM;
    struct addrinfo* res = nullptr;
    if (getaddrinfo(host.c_str(), "43", &hints, &res) != 0 || !res) {
        return false;
    }
    struct sockaddr_in resolved{};
    std::memcpy(&resolved, res->ai_addr, sizeof(resolved));
    freeaddrinfo(res);

    {
        std::lock_guard<std::mutex> lock(cacheMutex);
        cache[host] = resolved;
    }
    outAddr = resolved;
    return true;
}

// Returns: 1 = available, 0 = taken, -1 = unknown/error
int queryWhoisTcp(const std::string& domain, const std::string& tld, int timeoutMs) {
    std::string server = whoisServerForTld(tld);
    struct sockaddr_in addr{};
    if (!resolveHostCached(server, addr)) return -1;

    int sock = socket(AF_INET, SOCK_STREAM, 0);
    if (sock < 0) return -1;

    int flags = fcntl(sock, F_GETFL, 0);
    fcntl(sock, F_SETFL, flags | O_NONBLOCK);

    int conn = connect(sock, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr));
    if (conn < 0 && errno != EINPROGRESS) {
        close(sock);
        return -1;
    }

    struct pollfd pfd{};
    pfd.fd = sock;
    pfd.events = POLLOUT;
    if (poll(&pfd, 1, timeoutMs) <= 0 || !(pfd.revents & POLLOUT)) {
        close(sock);
        return -1;
    }

    int soErr = 0;
    socklen_t soLen = sizeof(soErr);
    if (getsockopt(sock, SOL_SOCKET, SO_ERROR, &soErr, &soLen) < 0 || soErr != 0) {
        close(sock);
        return -1;
    }

    std::string req = (tld == "com" || tld == "net") ? ("=" + domain + "\r\n") : (domain + "\r\n");
    send(sock, req.data(), req.size(), 0);

    std::string resp;
    resp.reserve(1024);
    char buf[1024];
    auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeoutMs);
    while (resp.size() < 8192) {
        auto remaining = std::chrono::duration_cast<std::chrono::milliseconds>(
            deadline - std::chrono::steady_clock::now()).count();
        if (remaining <= 0) break;
        pfd.events = POLLIN;
        int pr = poll(&pfd, 1, static_cast<int>(remaining));
        if (pr <= 0) break;
        ssize_t n = recv(sock, buf, sizeof(buf), 0);
        if (n <= 0) break;
        resp.append(buf, static_cast<std::size_t>(n));
    }
    close(sock);

    if (resp.empty()) return -1;
    std::string low = toLowerCopy(resp);

    static const char* takenMarkers[] = {
        "registrar:", "creation date:", "registry domain id:", "domain name:", "nserver:"
    };
    static const char* freeMarkers[] = {
        "no match", "not found", "no entries found", "no data found",
        "domain not found", "no object found", "is free", "is available"
    };

    for (const char* m : takenMarkers) {
        if (low.find(m) != std::string::npos) return 0;
    }
    for (const char* m : freeMarkers) {
        if (low.find(m) != std::string::npos) return 1;
    }
    return -1;
}

class CandidateProducer {
public:
    CandidateProducer(const BruteforceOptions& opts, std::mt19937& rng)
        : opts_(opts),
          alphabet_(opts.includeHyphens ? "abcdefghijklmnopqrstuvwxyz-" : "abcdefghijklmnopqrstuvwxyz"),
          rng_(rng),
          curLen_(std::clamp(opts.minLen, 1, 12)) {
        maxLen_ = std::clamp(std::max(opts.minLen, opts.maxLen), curLen_, 12);
        if (!opts.randomSample) {
            if (!opts.startFrom.empty()) {
                std::string sf = toLowerCopy(opts.startFrom);
                if (static_cast<int>(sf.size()) >= curLen_ && static_cast<int>(sf.size()) <= maxLen_) {
                    curLen_ = static_cast<int>(sf.size());
                    indices_.resize(curLen_, 0);
                    for (int i = 0; i < curLen_; ++i) {
                        std::size_t pos = alphabet_.find(sf[i]);
                        indices_[i] = (pos == std::string::npos) ? 0 : pos;
                    }
                    return;
                }
            }
            indices_.assign(curLen_, 0);
        }
    }

    bool next(std::string& out) {
        if (opts_.randomSample) {
            static const char vowels[] = "aeiou";
            static const char consonants[] = "bcdfghjklmnprstvwxz";
            std::uniform_int_distribution<int> lenDist(std::clamp(opts_.minLen, 1, 12), maxLen_);
            std::uniform_int_distribution<std::size_t> alphaDist(0, alphabet_.size() - 1);
            std::uniform_int_distribution<int> vowelDist(0, 4);
            std::uniform_int_distribution<int> consDist(0, 18);
            std::uniform_int_distribution<int> coin(0, 1);

            for (int attempt = 0; attempt < 200; ++attempt) {
                int len = lenDist(rng_);
                std::string cand;
                cand.reserve(len);
                if (opts_.pronounceableOnly) {
                    bool nextVowel = (coin(rng_) == 0);
                    for (int i = 0; i < len; ++i) {
                        cand.push_back(nextVowel ? vowels[vowelDist(rng_)] : consonants[consDist(rng_)]);
                        nextVowel = !nextVowel;
                    }
                } else {
                    for (int i = 0; i < len; ++i) {
                        cand.push_back(alphabet_[alphaDist(rng_)]);
                    }
                }
                if (cand.front() == '-' || cand.back() == '-') continue;
                if (opts_.pronounceableOnly && !isPronounceable(cand)) continue;
                if (seen_.insert(cand).second) {
                    out = std::move(cand);
                    return true;
                }
            }
            return false;
        }

        while (curLen_ <= maxLen_) {
            if (indices_.empty()) {
                indices_.assign(curLen_, 0);
            }
            std::string cand(curLen_, 'a');
            for (int i = 0; i < curLen_; ++i) {
                cand[i] = alphabet_[indices_[i]];
            }
            advance();
            if (cand.front() == '-' || cand.back() == '-') continue;
            if (opts_.pronounceableOnly && !isPronounceable(cand)) continue;
            out = std::move(cand);
            return true;
        }
        return false;
    }

private:
    void advance() {
        for (int i = curLen_ - 1; i >= 0; --i) {
            if (++indices_[i] < alphabet_.size()) {
                return;
            }
            indices_[i] = 0;
        }
        curLen_++;
        if (curLen_ <= maxLen_) {
            indices_.assign(curLen_, 0);
        }
    }

    const BruteforceOptions& opts_;
    std::string alphabet_;
    std::mt19937& rng_;
    int curLen_;
    int maxLen_;
    std::vector<std::size_t> indices_;
    std::unordered_set<std::string> seen_;
};

#endif // !defined(_WIN32) && !defined(__EMSCRIPTEN__)

} // namespace

std::vector<BruteforceHit> bruteforceDomains(const BruteforceOptions& rawOpts, std::mt19937& rng) {
    std::vector<BruteforceHit> results;
#if defined(_WIN32) || defined(__EMSCRIPTEN__)
    (void)rawOpts;
    (void)rng;
    std::cerr << "Warning: --bruteforce-domains requires POSIX sockets (Linux/macOS).\n";
    return results;
#else
    BruteforceOptions opts = rawOpts;
    opts.tld = normalizeTld(opts.tld);
    opts.minLen = std::clamp(opts.minLen, 1, 12);
    opts.maxLen = std::clamp(std::max(opts.minLen, opts.maxLen), opts.minLen, 12);
    int numThreads = std::clamp(opts.threads, 1, 64);

    g_stopRequested.store(false);
    auto prevSigInt = std::signal(SIGINT, handleBruteforceSignal);

    const auto& resolvers = publicDnsResolvers();
    CandidateProducer producer(opts, rng);
    std::mutex prodMutex;
    std::mutex outMutex;
    std::atomic<std::size_t> probes{0};
    std::atomic<std::size_t> hits{0};
    std::atomic<std::size_t> resolverIdx{0};

    std::ofstream logStream;
    if (!opts.logFile.empty()) {
        logStream.open(opts.logFile, std::ios::out | std::ios::app);
    }

    auto worker = [&]() {
        std::size_t localSinceSleep = 0;
        while (!g_stopRequested.load()) {
            if (opts.maxResults > 0 && hits.load() >= opts.maxResults) break;

            std::size_t myProbe = probes.fetch_add(1) + 1;
            if (opts.maxProbes > 0 && myProbe > opts.maxProbes) break;

            std::string label;
            {
                std::lock_guard<std::mutex> lock(prodMutex);
                if (!producer.next(label)) break;
            }

            if (opts.throttle > 0 && opts.sleepMs > 0) {
                localSinceSleep++;
                if (localSinceSleep >= static_cast<std::size_t>(opts.throttle)) {
                    localSinceSleep = 0;
                    std::this_thread::sleep_for(std::chrono::milliseconds(opts.sleepMs));
                }
            }

            std::string domain = label + "." + opts.tld;
            std::size_t r1 = resolverIdx.fetch_add(1) % resolvers.size();
            uint16_t txId = static_cast<uint16_t>((myProbe * 7919) & 0xFFFF);
            int dnsRes = queryDnsNsOnce(domain, resolvers[r1], txId, opts.timeoutMs);
            if (dnsRes < 0) {
                std::size_t r2 = (r1 + 1) % resolvers.size();
                dnsRes = queryDnsNsOnce(domain, resolvers[r2], static_cast<uint16_t>(txId + 1), opts.timeoutMs);
            }

            if (dnsRes == 1) {
                bool available = false;
                if (opts.skipWhois) {
                    available = true;
                } else {
                    int w = queryWhoisTcp(domain, opts.tld, opts.timeoutMs + 800);
                    available = (w == 1);
                }

                if (available) {
                    std::lock_guard<std::mutex> lock(outMutex);
                    if (opts.maxResults == 0 || results.size() < opts.maxResults) {
                        results.push_back({label, domain, opts.tld});
                        hits.store(results.size());
                        if (logStream.is_open()) {
                            logStream << domain << "\n";
                            logStream.flush();
                        }
                        if (opts.verbose) {
                            std::cerr << "[AVAILABLE] " << domain << "\n";
                        }
                    }
                }
            }
        }
    };

    std::vector<std::thread> pool;
    pool.reserve(numThreads);
    for (int i = 0; i < numThreads; ++i) {
        pool.emplace_back(worker);
    }
    for (auto& t : pool) {
        if (t.joinable()) t.join();
    }

    std::signal(SIGINT, prevSigInt);
    return results;
#endif
}

} // namespace namgen
