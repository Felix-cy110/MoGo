#include "mogo/native/native_core.hpp"
#ifdef MOGO_FEATURE_MOGO_AGENT
#include "mogo/mogo_agent/deepseek/http_transport.hpp"
#endif
#include <jni.h>
#include <memory>
#include <stdexcept>
#include <string>

namespace {
// JNI modified UTF-8 cannot represent emoji faithfully. Decode/encode through Java UTF-8 bytes.
std::string utf8(JNIEnv* env, jstring value) {
    auto string_class = env->FindClass("java/lang/String");
    auto get_bytes = env->GetMethodID(string_class, "getBytes", "(Ljava/lang/String;)[B");
    auto charset = env->NewStringUTF("UTF-8");
    auto bytes = static_cast<jbyteArray>(env->CallObjectMethod(value, get_bytes, charset));
    if (env->ExceptionCheck() || !bytes) throw std::runtime_error("String conversion failed");
    std::string result(env->GetArrayLength(bytes), '\0');
    env->GetByteArrayRegion(bytes, 0, static_cast<jsize>(result.size()), reinterpret_cast<jbyte*>(result.data()));
    env->DeleteLocalRef(bytes); env->DeleteLocalRef(charset); env->DeleteLocalRef(string_class);
    return result;
}
jstring javaString(JNIEnv* env, const std::string& value) {
    auto bytes = env->NewByteArray(static_cast<jsize>(value.size()));
    env->SetByteArrayRegion(bytes, 0, static_cast<jsize>(value.size()), reinterpret_cast<const jbyte*>(value.data()));
    auto cls = env->FindClass("java/lang/String");
    auto ctor = env->GetMethodID(cls, "<init>", "([BLjava/lang/String;)V");
    auto charset = env->NewStringUTF("UTF-8");
    auto result = static_cast<jstring>(env->NewObject(cls, ctor, bytes, charset));
    env->DeleteLocalRef(bytes); env->DeleteLocalRef(cls); env->DeleteLocalRef(charset);
    return result;
}
void fail(JNIEnv* env) {
    if (!env->ExceptionCheck()) env->ThrowNew(env->FindClass("java/lang/IllegalStateException"), "Native storage failed");
}

#ifdef MOGO_FEATURE_MOGO_AGENT
class AndroidHttpTransport final : public mogo::mogo_agent::HttpTransport {
public:
    AndroidHttpTransport(JNIEnv* env, jobject module) {
        if (env->GetJavaVM(&vm_) != JNI_OK) throw std::runtime_error("Java VM is unavailable");
        module_ = env->NewGlobalRef(module);
        if (!module_) throw std::runtime_error("Native module reference failed");
    }

    ~AndroidHttpTransport() override {
        JNIEnv* env = nullptr;
        bool attached = false;
        if (vm_->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK) {
            if (vm_->AttachCurrentThread(&env, nullptr) != JNI_OK) return;
            attached = true;
        }
        env->DeleteGlobalRef(module_);
        if (attached) vm_->DetachCurrentThread();
    }

    mogo::mogo_agent::HttpResponse post(const mogo::mogo_agent::HttpRequest& request) override {
        JNIEnv* env = nullptr;
        if (vm_->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK) {
            throw std::runtime_error("HTTP transport thread is not attached");
        }
        const auto authorization = request.headers.find("Authorization");
        if (authorization == request.headers.end()) throw std::runtime_error("Authorization is missing");
        auto module_class = env->GetObjectClass(module_);
        auto method = env->GetMethodID(module_class, "performHttpRequest",
            "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;");
        if (!method) {
            env->DeleteLocalRef(module_class);
            throw std::runtime_error("HTTP bridge is unavailable");
        }
        auto url = javaString(env, request.url);
        auto header = javaString(env, authorization->second);
        auto body = javaString(env, request.body);
        auto raw = static_cast<jstring>(env->CallObjectMethod(module_, method, url, header, body));
        env->DeleteLocalRef(url);
        env->DeleteLocalRef(header);
        env->DeleteLocalRef(body);
        env->DeleteLocalRef(module_class);
        if (env->ExceptionCheck() || !raw) {
            env->ExceptionClear();
            throw std::runtime_error("HTTP request failed");
        }
        const auto response = utf8(env, raw);
        env->DeleteLocalRef(raw);
        const auto separator = response.find('\n');
        if (separator == std::string::npos) throw std::runtime_error("Invalid HTTP response envelope");
        return {.status = std::stoi(response.substr(0, separator)), .body = response.substr(separator + 1)};
    }

private:
    JavaVM* vm_{};
    jobject module_{};
};
#endif
}
extern "C" JNIEXPORT jlong JNICALL
Java_com_mogo_nativecore_MoGoNativeModule_nativeCreate(JNIEnv* env, jobject module, jstring directory) {
    try {
        return reinterpret_cast<jlong>(new mogo::native::NativeCore(
            utf8(env, directory)
#ifdef MOGO_FEATURE_MOGO_AGENT
            , std::make_unique<AndroidHttpTransport>(env, module)
#endif
        ));
    }
    catch (...) { fail(env); return 0; }
}
extern "C" JNIEXPORT jstring JNICALL
Java_com_mogo_nativecore_MoGoNativeModule_nativeExecute(JNIEnv* env, jobject, jlong handle, jstring method, jstring payload) {
    try {
        if (!handle) throw std::runtime_error("Missing native handle");
        return javaString(env, reinterpret_cast<mogo::native::NativeCore*>(handle)->execute(utf8(env, method), utf8(env, payload)));
    } catch (...) { fail(env); return nullptr; }
}
extern "C" JNIEXPORT void JNICALL
Java_com_mogo_nativecore_MoGoNativeModule_nativeDestroy(JNIEnv*, jobject, jlong handle) {
    delete reinterpret_cast<mogo::native::NativeCore*>(handle);
}
