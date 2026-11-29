#import "MoGoNativeModule.h"
#import <React/RCTBridgeModule.h>
#include "mogo/native/native_core.hpp"
#ifdef MOGO_FEATURE_MOGO_AGENT
#include "mogo/mogo_agent/deepseek/http_transport.hpp"
#endif
#include <atomic>
#include <memory>
#include <stdexcept>

static const NSUInteger MoGoMaxBackupBytes = 350UL * 1024UL * 1024UL;

namespace {

#ifdef MOGO_FEATURE_MOGO_AGENT
NSString *MoGoString(const std::string& value) {
    return [[NSString alloc] initWithBytes:value.data() length:value.size() encoding:NSUTF8StringEncoding];
}

class AppleHttpTransport final : public mogo::mogo_agent::HttpTransport {
public:
    mogo::mogo_agent::HttpResponse post(const mogo::mogo_agent::HttpRequest& request) override {
        NSURL *url = [NSURL URLWithString:MoGoString(request.url)];
        if (!url || ![url.scheme isEqualToString:@"https"] || ![url.host isEqualToString:@"api.deepseek.com"] ||
            ![url.path isEqualToString:@"/responses"]) {
            throw std::runtime_error("Network destination is not allowed");
        }
        NSMutableURLRequest *nativeRequest = [NSMutableURLRequest requestWithURL:url];
        nativeRequest.HTTPMethod = @"POST";
        nativeRequest.timeoutInterval = request.timeout_seconds;
        nativeRequest.HTTPBody = [NSData dataWithBytes:request.body.data() length:request.body.size()];
        for (const auto& [name, value] : request.headers) {
            [nativeRequest setValue:MoGoString(value) forHTTPHeaderField:MoGoString(name)];
        }

        dispatch_semaphore_t completed = dispatch_semaphore_create(0);
        __block NSData *responseData = nil;
        __block NSHTTPURLResponse *httpResponse = nil;
        __block NSError *requestError = nil;
        NSURLSessionDataTask *task = [[NSURLSession sharedSession]
            dataTaskWithRequest:nativeRequest
            completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
                responseData = data;
                httpResponse = (NSHTTPURLResponse *)response;
                requestError = error;
                dispatch_semaphore_signal(completed);
            }];
        [task resume];
        const auto timeout = dispatch_time(DISPATCH_TIME_NOW,
            static_cast<int64_t>((request.timeout_seconds + 1) * NSEC_PER_SEC));
        if (dispatch_semaphore_wait(completed, timeout) != 0) {
            [task cancel];
            throw std::runtime_error("HTTP request timed out");
        }
        if (requestError || !httpResponse) throw std::runtime_error("HTTP request failed");
        std::string body;
        if (responseData.length > 0) {
            body.assign(static_cast<const char *>(responseData.bytes), responseData.length);
        }
        return {.status = static_cast<int>(httpResponse.statusCode), .body = std::move(body)};
    }
};
#endif

}  // namespace

@implementation MoGoNativeModule {
    dispatch_queue_t _worker;
    std::atomic_bool _invalidated;
    std::unique_ptr<mogo::native::NativeCore> _core;
}
RCT_EXPORT_MODULE(NativeMoGo)
+ (BOOL)requiresMainQueueSetup { return NO; }
- (instancetype)init {
    if ((self = [super init])) _worker = dispatch_queue_create("com.mogo.native-core", DISPATCH_QUEUE_SERIAL);
    return self;
}
- (void)execute:(NSString *)method payload:(NSString *)payload resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
    dispatch_async(_worker, ^{
        try {
            if (self->_invalidated.load()) throw std::runtime_error("Native module is invalidated");
            if (!self->_core) {
                NSURL *base = [[NSFileManager defaultManager] URLForDirectory:NSApplicationSupportDirectory
                    inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];
                if (!base) throw std::runtime_error("Private storage is unavailable");
                self->_core = std::make_unique<mogo::native::NativeCore>(
                    [[base URLByAppendingPathComponent:@"MoGo"] path].UTF8String
#ifdef MOGO_FEATURE_MOGO_AGENT
                    , std::make_unique<AppleHttpTransport>()
#endif
                );
            }
            const auto response = self->_core->execute(method.UTF8String, payload.UTF8String);
            resolve([[NSString alloc] initWithBytes:response.data() length:response.size() encoding:NSUTF8StringEncoding]);
        } catch (const std::exception&) {
            reject(@"NATIVE_STORAGE_FAILED", @"Native storage failed", nil);
        }
    });
}
- (void)writeBackupFile:(NSString *)fileName content:(NSString *)content resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
    dispatch_async(_worker, ^{
        @try {
            if (self->_invalidated.load()) @throw [NSException exceptionWithName:@"MoGoInvalidated" reason:@"Native module is invalidated" userInfo:nil];
            if (![[fileName lastPathComponent] isEqualToString:fileName] || ![[fileName pathExtension] isEqualToString:@"mogo"]) {
                @throw [NSException exceptionWithName:@"MoGoFileName" reason:@"Invalid backup file name" userInfo:nil];
            }
            NSURL *directory = [[[NSFileManager defaultManager] URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask] firstObject];
            directory = [directory URLByAppendingPathComponent:@"MoGoBackups" isDirectory:YES];
            NSError *error = nil;
            [[NSFileManager defaultManager] createDirectoryAtURL:directory withIntermediateDirectories:YES attributes:nil error:&error];
            NSURL *file = [directory URLByAppendingPathComponent:fileName];
            if (error || ![content writeToURL:file atomically:YES encoding:NSUTF8StringEncoding error:&error]) {
                @throw [NSException exceptionWithName:@"MoGoWriteFailed" reason:@"Unable to write backup file" userInfo:nil];
            }
            resolve(file.absoluteString);
        } @catch (NSException *exception) {
            reject(@"NATIVE_STORAGE_FAILED", exception.reason, nil);
        }
    });
}
- (void)readBackupFile:(NSString *)uri resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
    dispatch_async(_worker, ^{
        NSURL *url = [NSURL URLWithString:uri];
        BOOL scoped = [url startAccessingSecurityScopedResource];
        @try {
            if (self->_invalidated.load()) @throw [NSException exceptionWithName:@"MoGoInvalidated" reason:@"Native module is invalidated" userInfo:nil];
            NSError *error = nil;
            NSData *data = [NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:&error];
            if (error || !data || data.length > MoGoMaxBackupBytes) {
                @throw [NSException exceptionWithName:@"MoGoReadFailed" reason:@"Unable to read backup file" userInfo:nil];
            }
            NSString *content = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
            if (!content) @throw [NSException exceptionWithName:@"MoGoEncoding" reason:@"Invalid backup encoding" userInfo:nil];
            resolve(content);
        } @catch (NSException *exception) {
            reject(@"NATIVE_STORAGE_FAILED", exception.reason, nil);
        } @finally {
            if (scoped) [url stopAccessingSecurityScopedResource];
        }
    });
}
- (void)invalidate {
    if (!_invalidated.exchange(true)) {
        // Release after queued IO; a reload must not retain the old SQLite handle.
        dispatch_async(_worker, ^{ self->_core.reset(); });
    }
}
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params {
    return std::make_shared<facebook::react::NativeMoGoSpecJSI>(params);
}
@end
