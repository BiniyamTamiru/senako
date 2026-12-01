"use client";

import { useEffect, useState } from "react";
import Header from "@/components/Header";
import { signIn, getProviders } from "next-auth/react";

export default function SignIn() {
  const [providers, setProviders] = useState(null);

  useEffect(() => {
    const fetchProviders = async () => {
      const availableProviders = await getProviders();
      setProviders(availableProviders);
    };

    fetchProviders();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="flex flex-col lg:flex-row items-center justify-center gap-10 mt-20 px-6">

        {/* Sign In Illustration */}
        <img
          className="w-full max-w-[650px] h-auto object-contain"
          src="/image/signin.png"
          alt="Join the Senako community"
        />

        {/* Authentication Providers */}
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">

          <div className="flex justify-center mb-6">
            <img
              src="/image/logo.png"
              alt="Senako Logo"
              className="w-20 h-20 object-contain"
            />
          </div>

          <h1 className="text-3xl font-bold text-center text-gray-800">
            Welcome to Senako
          </h1>

          <p className="text-center text-gray-500 mt-3 mb-8">
            Share your story with the Senako community.
          </p>

          <div className="space-y-4">
            {providers &&
              Object.values(providers)
                .filter((provider) => provider.id !== "credentials")
                .map((provider) => (
                  <button
                    key={provider.id}
                    onClick={() =>
                      signIn(provider.id, {
                        callbackUrl: "/",
                      })
                    }
                    className="cursor-pointer bg-red-400 rounded-lg p-3 text-white hover:bg-red-500 w-full flex items-center justify-center gap-3 rounded-xl border border-gray-200 py-3 font-semibold text-gray-700 transition hover:bg-purple-50 hover:border-purple-400"
                  >
                    <span>Continue with {provider.name}</span>
                  </button>
                ))}
          </div>

          {!providers && (
            <p className="text-center text-gray-400">
              Loading providers...
            </p>
          )}

          <p className="text-center text-sm text-gray-400 mt-8">
            By continuing, you agree to Senako's Terms and Privacy Policy.
          </p>

        </div>
      </div>
    </div>
  );
}