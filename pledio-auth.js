// pledio Unified Auth Client (Google OAuth 2.0 + KakaoTalk OAuth 2.0 + Cloudflare D1 Studio Sync)
// After changing this file, raise ?v= in every page that loads it: on pledio.studio browsers keep .js files for 4 hours.
(function () {
  const KAKAO_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="#191919" aria-hidden="true"><path d="M12 4C6.925 4 2.8 7.255 2.8 11.27c0 2.59 1.718 4.864 4.31 6.15-.14.513-.902 3.303-.933 3.524 0 0-.019.156.083.216.102.06.222.014.222.014.293-.04 3.394-2.222 3.93-2.6.515.073 1.045.112 1.588.112 5.075 0 9.2-3.255 9.2-7.416C21.2 7.255 17.075 4 12 4z"/></svg>`;
  const GOOGLE_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>`;

  let authState = {
    loaded: false,
    authenticated: false,
    user: null,
    providers: { google: false, kakao: false },
    callbacks: {
      google: location.origin + "/api/auth/google/callback",
      kakao: location.origin + "/api/auth/kakao/callback"
    }
  };

  const BAG_KEY = "pledio_studio_bag_v1";

  // Read a bag without "draft-royal-1", a sample that older versions put in every bag.
  function cleanBag(items) {
    return Array.isArray(items) ? items.filter(x => x && x.id !== "draft-royal-1") : [];
  }

  function readLocalBag() {
    try { return cleanBag(JSON.parse(localStorage.getItem(BAG_KEY) || "[]")); } catch (e) { return []; }
  }

  function refreshBagBadge() {
    const el = document.getElementById("studio-bag-count");
    if (el) el.textContent = String(readLocalBag().length);
  }

  function currentNextPath() {
    const u = new URL(location.href);
    u.searchParams.delete("login");
    u.searchParams.delete("auth_error");
    u.searchParams.delete("auth_setup");
    return u.pathname + u.search + u.hash;
  }

  function saveFilmmakerDraft() {
    // `fm` is the Filmmaker page's top-level const, so it is not a property of window.
    if (typeof fm !== "undefined") {
      try {
        const g = fm.grade || "basic";
        const price = g === "premium" ? 350000 : (g === "signature" ? 149000 : 19000);
        const title = `${fm.groom || "신랑"} & ${fm.bride || "신부"} · ${g.toUpperCase()} 식전영상 시안`;
        const items = readLocalBag();
        const draft = {
          id: "draft-studio-" + g,
          type: "film",
          grade: g,
          title,
          meta: `${fm.date || "예식일 미정"} · ${fm.venue || "예식장"}`,
          price,
          checked: true,
          editUrl: "./pledio_filmmaker.html?grade=" + g
        };
        const idx = items.findIndex(x => x.id === draft.id);
        if (idx >= 0) items[idx] = draft; else items.unshift(draft);
        localStorage.setItem(BAG_KEY, JSON.stringify(items));
      } catch (e) {}
    }
  }

  window.pledioStartOAuth = function (provider, overrideNext) {
    // Only the "save my draft" buttons pass overrideNext; a plain login must not add anything.
    if (overrideNext) saveFilmmakerDraft();
    const next = overrideNext || currentNextPath();
    location.href = `/api/auth/${provider}?next=${encodeURIComponent(next)}`;
  };

  window.pledioLogout = async function () {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } catch (e) {}
    try { localStorage.setItem("pledio_logged_in", "false"); } catch (e) {}
    authState.authenticated = false;
    authState.user = null;
    renderLoginModalContent();
    updateHeaderUserUI();
    if (typeof window.closeLoginModal === "function") window.closeLoginModal();
    if (typeof window.showToast === "function") window.showToast("로그아웃되었습니다.");
  };

  window.pledioAskWithdraw = function () {
    const modal = document.getElementById("login-modal");
    if (!modal || !authState.authenticated) return;
    modal.innerHTML = `
      <div class="bg-white max-w-md w-full p-7 sm:p-8 border border-neutral-300 shadow-2xl space-y-6 text-left">
        <h3 class="font-serif-lux text-2xl font-bold text-neutral-950">탈퇴하시겠습니까?</h3>
        <div class="space-y-4 text-sm text-neutral-700 leading-relaxed">
          <div>
            <p class="font-bold text-neutral-950">바로 삭제되며 되돌릴 수 없습니다</p>
            <ul class="mt-1.5 list-disc pl-5 space-y-1">
              <li>로그인할 때 받은 회원 정보</li>
              <li>내 작업실에 담은 시안과 상품 (이 기기에 저장된 것 포함)</li>
            </ul>
          </div>
          <div>
            <p class="font-bold text-neutral-950">남는 정보</p>
            <p class="mt-1.5">보내 주신 1:1 문의는 상담 기록으로 3년간 보관합니다. 더 일찍 삭제하기를 원하시면 고객센터로 알려 주세요.</p>
          </div>
        </div>
        <p id="withdraw-error" role="alert" class="hidden text-sm font-bold text-red-700"></p>
        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" id="withdraw-cancel" onclick="closeLoginModal()" class="py-3.5 bg-neutral-950 text-white text-sm font-bold cursor-pointer hover:bg-[#8C6A3A] transition">계속 이용하기</button>
          <button type="button" id="withdraw-confirm" onclick="pledioWithdraw()" class="py-3.5 border border-neutral-300 text-neutral-900 text-sm font-bold cursor-pointer hover:border-neutral-950 transition disabled:opacity-50">탈퇴하기</button>
        </div>
      </div>
    `;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    document.getElementById("withdraw-cancel").focus();
  };

  window.pledioWithdraw = async function () {
    const btn = document.getElementById("withdraw-confirm");
    const errorBox = document.getElementById("withdraw-error");
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    btn.textContent = "처리 중";
    errorBox.classList.add("hidden");
    let status = 0;
    try {
      status = (await fetch("/api/auth/withdraw", { method: "POST", credentials: "same-origin" })).status;
    } catch (e) {}
    if (status !== 200) {
      btn.disabled = false;
      btn.textContent = "탈퇴하기";
      errorBox.textContent = status === 401
        ? "로그인이 만료되었습니다. 새로고침한 뒤 다시 로그인해 주세요."
        : "탈퇴를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
      errorBox.classList.remove("hidden");
      return;
    }
    authState.authenticated = false;
    authState.user = null;
    try {
      localStorage.removeItem(BAG_KEY);
      localStorage.setItem("pledio_logged_in", "false");
    } catch (e) {}
    if (typeof window.renderBag === "function") window.renderBag();
    refreshBagBadge();
    updateHeaderUserUI();
    renderLoginModalContent();
    window.closeLoginModal();
    if (typeof window.showToast === "function") window.showToast("탈퇴가 완료되었습니다. 그동안 이용해 주셔서 감사합니다.");
  };

  function ensureLoginModalExists() {
    let modal = document.getElementById("login-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "login-modal";
      modal.className = "fixed inset-0 z-50 bg-black/60 backdrop-blur-xs hidden items-center justify-center p-4";
      modal.addEventListener("click", (e) => { if (e.target === modal) window.closeLoginModal(); });
      document.body.appendChild(modal);
    }
    window.openLoginModal = function () {
      renderLoginModalContent();
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    };
    window.closeLoginModal = function () {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    };
    return modal;
  }

  function socialButtonsHtml(nextPath, actionLabel) {
    const labelKakao = actionLabel ? `카카오로 1초 시작하고 ${actionLabel}` : "카카오로 1초 시작하기";
    const labelGoogle = actionLabel ? `Google로 시작하고 ${actionLabel}` : "Google로 계속하기";
    const nextArg = nextPath ? `'${nextPath.replace(/'/g, "\\'")}'` : "null";
    return `
      <div class="space-y-3">
        <button type="button" onclick="pledioStartOAuth('kakao', ${nextArg})"
          class="w-full py-3.5 px-4 bg-[#FEE500] text-[#191919] text-sm font-bold flex items-center justify-center gap-2.5 cursor-pointer hover:brightness-95 transition">
          ${KAKAO_SVG}
          <span>${labelKakao}</span>
        </button>
        <button type="button" onclick="pledioStartOAuth('google', ${nextArg})"
          class="w-full py-3.5 px-4 bg-white border border-neutral-300 text-neutral-900 text-sm font-bold flex items-center justify-center gap-2.5 cursor-pointer hover:bg-neutral-50 hover:border-neutral-950 transition">
          ${GOOGLE_SVG}
          <span>${labelGoogle}</span>
        </button>
      </div>
    `;
  }

  function renderLoginModalContent(setupProvider) {
    const modal = ensureLoginModalExists();

    if (setupProvider) {
      const isKakao = setupProvider === "kakao";
      const cbUrl = isKakao ? authState.callbacks.kakao : authState.callbacks.google;
      modal.innerHTML = `
        <div class="bg-white max-w-lg w-full p-7 sm:p-8 border border-neutral-300 shadow-2xl space-y-5 text-left">
          <div class="flex items-start justify-between gap-4">
            <div>
              <div class="text-xs font-bold tracking-[0.2em] uppercase text-[#8C6A3A]">OAUTH KEY SETUP REQUIRED</div>
              <h3 class="font-serif-lux text-2xl font-bold text-neutral-950 mt-1">${isKakao ? "카카오 로그인" : "Google 로그인"} API 키 연동 안내</h3>
            </div>
            <button type="button" onclick="closeLoginModal()" class="text-xs font-bold text-neutral-500 hover:text-neutral-950 cursor-pointer">닫기</button>
          </div>
          <p class="text-xs sm:text-sm text-neutral-700 leading-relaxed">
            백엔드 OAuth 시스템과 Cloudflare D1 회원 DB 구축은 완료되었습니다.
            ${isKakao ? "Kakao Developers에서 발급받은 <strong>REST API 키</strong>" : "Google Cloud Console에서 발급받은 <strong>Client ID / Secret</strong>"}를 등록하면 즉시 실제 로그인이 활성화됩니다.
          </p>
          <div class="bg-[#F7F5F2] border border-neutral-200 p-4 space-y-2.5 text-xs">
            <div class="font-bold text-neutral-900">1. 콘솔에 등록할 Redirect URI (승인된 리디렉션 URI)</div>
            <div class="flex items-center gap-2">
              <code class="flex-1 px-3 py-2 bg-white border border-neutral-300 text-[11px] text-neutral-900 select-all overflow-x-auto">${cbUrl}</code>
              <button type="button" onclick="navigator.clipboard.writeText('${cbUrl}'); if(window.showToast) showToast('Redirect URI가 복사되었습니다.');" class="px-3 py-2 bg-neutral-950 text-white font-bold cursor-pointer shrink-0">복사</button>
            </div>
            <div class="font-bold text-neutral-900 pt-2">2. Cloudflare Pages 환경변수 이름</div>
            <div class="text-neutral-700 leading-relaxed">
              ${isKakao
                ? "<code>KAKAO_CLIENT_ID</code> (필수 · REST API 키), <code>KAKAO_CLIENT_SECRET</code> (선택)"
                : "<code>GOOGLE_CLIENT_ID</code> (필수), <code>GOOGLE_CLIENT_SECRET</code> (필수)"}
            </div>
          </div>
          <div class="flex justify-end">
            <button type="button" onclick="renderDefaultLoginModal()" class="px-5 py-2.5 bg-neutral-950 text-white text-xs font-bold cursor-pointer">확인</button>
          </div>
        </div>
      `;
      return;
    }

    if (authState.authenticated && authState.user) {
      const u = authState.user;
      const badgeText = u.provider === "kakao" ? "카카오 계정으로 로그인됨" : "Google 계정으로 로그인됨";
      modal.innerHTML = `
        <div class="bg-white max-w-md w-full p-7 sm:p-8 border border-neutral-300 shadow-2xl space-y-6 text-left">
          <div class="flex items-start justify-between gap-4">
            <div>
              <div class="text-xs font-bold tracking-[0.2em] uppercase text-[#8C6A3A]">MY PLEDIO ACCOUNT</div>
              <h3 class="font-serif-lux text-2xl font-bold text-neutral-950 mt-1">내 계정 · 작업실</h3>
            </div>
            <button type="button" onclick="closeLoginModal()" class="text-xs font-bold text-neutral-500 hover:text-neutral-950 cursor-pointer">닫기</button>
          </div>

          <div class="flex items-center gap-4 p-4 bg-[#F7F5F2] border border-neutral-200">
            ${memberIcon("w-12 h-12", 12)}
            <div class="min-w-0 flex-1">
              <div class="font-bold text-sm text-neutral-950">${badgeText}</div>
              ${u.email ? `<div class="text-xs text-neutral-600 truncate">${u.email}</div>` : ""}
            </div>
          </div>

          <div class="space-y-2.5">
            <a href="./pledio_mypage.html" class="block w-full py-3.5 bg-neutral-950 text-white text-center text-xs sm:text-sm font-bold tracking-wider uppercase hover:bg-[#8C6A3A] transition">
              내 작업실 · 통합 장바구니 열기 →
            </a>
            <a href="./pledio_mypage.html#rsvp" class="block w-full py-3 border border-neutral-300 text-neutral-900 text-center text-xs font-bold hover:border-neutral-950 transition">
              모바일 청첩장 RSVP 대시보드
            </a>
          </div>

          <div class="pt-3 border-t border-neutral-200 flex items-center justify-between text-xs">
            <span class="text-neutral-500">작업물이 클라우드에 자동 동기화됩니다</span>
            <button type="button" onclick="pledioLogout()" class="font-bold text-neutral-700 underline underline-offset-4 hover:text-neutral-950 cursor-pointer">로그아웃</button>
          </div>
        </div>
      `;
      return;
    }

    modal.innerHTML = `
      <div class="bg-white max-w-md w-full p-7 sm:p-8 border border-neutral-300 shadow-2xl space-y-6 text-left">
        <div class="flex items-start justify-between gap-4">
          <div class="space-y-1">
            <div class="text-xs font-bold tracking-[0.2em] uppercase text-[#8C6A3A]">PLEDIO ACCOUNT</div>
            <h3 class="font-serif-lux text-2xl font-bold text-neutral-950">로그인 · 내 작업실</h3>
          </div>
          <button type="button" onclick="closeLoginModal()" class="text-xs font-bold text-neutral-500 hover:text-neutral-950 cursor-pointer">닫기</button>
        </div>
        <p class="text-sm text-neutral-700 leading-relaxed">
          카카오톡 또는 Google 계정으로 1초 만에 시작하세요. 저장한 식전영상 시안과 담아둔 오브제가 PC·모바일 어디서나 자동 연동됩니다.
        </p>
        ${socialButtonsHtml(null, "")}
        <div class="flex items-center justify-between text-xs text-neutral-500 pt-1 border-t border-neutral-100">
          <span>최초 로그인 시 내 작업실 자동 생성</span>
          <a href="./pledio_legal.html#privacy" class="underline hover:text-neutral-900">개인정보처리방침</a>
        </div>
      </div>
    `;
  }

  window.renderDefaultLoginModal = function () {
    renderLoginModalContent(null);
  };

  function upgradeFilmmakerSaveModal() {
    const saveModal = document.getElementById("save-modal");
    if (!saveModal) return;
    saveModal.innerHTML = `
      <div class="bg-white max-w-md w-full p-7 sm:p-8 border border-neutral-300 shadow-2xl space-y-6 text-left">
        <div class="flex items-start justify-between gap-4">
          <div class="space-y-1">
            <div class="text-xs font-bold tracking-[0.2em] uppercase text-[#8C6A3A]">SAVE YOUR DRAFT</div>
            <h3 id="save-modal-title" class="font-serif-lux text-2xl font-bold text-neutral-950">저장하고 원할 때 이어서 수정하세요</h3>
          </div>
          <button type="button" onclick="closeSaveModal()" class="text-xs font-bold text-neutral-500 hover:text-neutral-950 cursor-pointer">닫기</button>
        </div>
        <p class="text-sm text-neutral-700 leading-relaxed">
          지금 바로 결제하지 않으셔도 됩니다. 카카오톡 또는 Google로 간편 로그인하시면 <strong class="text-neutral-950">내 작업실에 시안이 안전하게 저장</strong>되어 모바일·PC 어디서든 이어서 수정하실 수 있습니다.
        </p>
        ${socialButtonsHtml("/pledio_mypage.html", "시안 저장하기")}
        <div class="text-xs text-neutral-500 text-center">저장된 시안과 사진은 외부에 절대 공개되지 않습니다.</div>
      </div>
    `;

    // If user is already logged in on Filmmaker, clicking save can directly save to My Studio without forcing re-login!
    const origOpenSave = window.openSaveModal;
    window.openSaveModal = function (customTitle) {
      if (authState.authenticated) {
        saveFilmmakerDraft();
        syncBagToCloud();
        location.href = "./pledio_mypage.html";
        return;
      }
      if (typeof origOpenSave === "function") origOpenSave(customTitle);
      else {
        saveModal.classList.remove("hidden");
        saveModal.classList.add("flex");
      }
    };
  }

  // Signed-in mark: borderless pledio diamond ring with centered "MY" inside the ring hole.
  function memberIcon(sizeClass, fontPx) {
    const fs = fontPx || 9;
    return `<span class="${sizeClass} relative inline-flex items-center justify-center shrink-0 select-none">
      <img src="./favicon.png?v=2" alt="" aria-hidden="true" class="w-full h-full object-contain block" />
      <span aria-hidden="true" style="position:absolute;left:50%;top:61.5%;transform:translate(-50%,-50%);font-size:${fs}px;line-height:1;font-weight:800;letter-spacing:-0.03em;color:#3F3930;">MY</span>
    </span>`;
  }

  function updateHeaderUserUI() {
    // The withdraw link at the bottom of My Studio is for signed-in members only.
    const withdrawRow = document.getElementById("member-withdraw");
    if (withdrawRow) withdrawRow.classList.toggle("hidden", !authState.authenticated);

    const loginBtns = document.querySelectorAll('button[onclick*="openLoginModal"]');
    loginBtns.forEach(btn => {
      if (authState.authenticated && authState.user) {
        btn.className = "inline-flex items-center justify-center p-0.5 transition cursor-pointer hover:opacity-75";
        btn.setAttribute("aria-label", "내 계정 열기");
        btn.title = "내 계정";
        btn.innerHTML = memberIcon("w-9 h-9", 9);
      } else {
        btn.removeAttribute("aria-label");
        btn.removeAttribute("title");
        btn.className = "inline-flex items-center gap-1.5 text-neutral-800 hover:text-[#8C6A3A] transition cursor-pointer p-1.5 text-xs font-bold";
        btn.innerHTML = `
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-3.8 3.6-6.5 8-6.5s8 2.7 8 6.5" />
          </svg>
          <span class="hidden md:inline">로그인</span>
        `;
      }
    });

    // Ensure Filmmaker header also shows login/account button next to 내 작업실
    const fmMyStudioLink = document.querySelector('header a[href="./pledio_mypage.html"]');
    if (fmMyStudioLink && !document.querySelector('button[onclick*="openLoginModal"]')) {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("onclick", "openLoginModal()");
      fmMyStudioLink.parentElement.appendChild(b);
      updateHeaderUserUI();
    }
  }

  async function syncBagToCloud() {
    if (!authState.authenticated) return;
    try {
      const items = readLocalBag();
      await fetch("/api/studio/bag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ items })
      });
    } catch (e) {}
  }

  function hookStudioBagSync() {
    if (typeof window.saveStudioBag === "function" && !window.__pledioBagHooked) {
      const orig = window.saveStudioBag;
      window.saveStudioBag = function (items) {
        orig(items);
        syncBagToCloud();
      };
      window.__pledioBagHooked = true;
    }
  }

  function ensureToastHelper() {
    if (typeof window.showToast === "function") return;
    let box = document.getElementById("pledio-toast");
    if (!box) {
      box = document.createElement("div");
      box.id = "pledio-toast";
      box.className = "fixed bottom-24 md:bottom-8 right-5 z-50 bg-neutral-950 text-white px-5 py-3.5 text-xs sm:text-sm shadow-2xl border border-neutral-700 hidden items-center gap-4";
      box.innerHTML = `<span id="pledio-toast-msg"></span><a href="./pledio_mypage.html" class="text-[#E6C78E] font-bold underline underline-offset-4 whitespace-nowrap">내 작업실 →</a>`;
      document.body.appendChild(box);
    }
    let timer = null;
    window.showToast = function (msg) {
      const txt = document.getElementById("pledio-toast-msg");
      if (txt) txt.textContent = msg;
      box.classList.remove("hidden");
      box.classList.add("flex");
      clearTimeout(timer);
      timer = setTimeout(() => {
        box.classList.add("hidden");
        box.classList.remove("flex");
      }, 3600);
    };
  }

  function setupInvitationPreviewModal() {
    if (window.__pledioInvPreviewReady) return;
    window.__pledioInvPreviewReady = true;

    const DEMOS = {
      doree: { label: "아틀리에 도레", url: "./pledio_invitation_demo.html" },
      najeon: { label: "나전 아틀리에", url: "./pledio_invitation_najeon.html" }
    };

    function ensureModal() {
      let modal = document.getElementById("inv-preview-modal");
      if (modal) return modal;
      modal = document.createElement("div");
      modal.id = "inv-preview-modal";
      modal.className = "fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm hidden items-center justify-center p-3 sm:p-6";
      modal.innerHTML = `
        <div style="border-radius:28px;" class="relative w-full max-w-[430px] h-[min(88vh,820px)] bg-[#FAF8F4] border border-[#C9A56A]/50 shadow-2xl overflow-hidden flex flex-col">
          <div class="px-4 py-3 bg-white/95 border-b border-neutral-200/80 flex items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-1.5">
              <button type="button" data-inv-tab="doree" style="border-radius:9999px;" class="px-3 py-1.5 text-xs font-bold transition cursor-pointer">아틀리에 도레</button>
              <button type="button" data-inv-tab="najeon" style="border-radius:9999px;" class="px-3 py-1.5 text-xs font-bold transition cursor-pointer">나전 아틀리에</button>
            </div>
            <div class="flex items-center gap-1.5">
              <a id="inv-preview-external" href="./pledio_invitation_demo.html" target="_blank" rel="noopener" data-no-modal="1" style="border-radius:9999px;" class="px-2.5 py-1 text-[11px] font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 transition">새 창 ↗</a>
              <button type="button" id="inv-preview-close" aria-label="미리보기 닫기" style="border-radius:9999px;" class="w-8 h-8 inline-flex items-center justify-center text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 transition cursor-pointer text-sm font-bold">✕</button>
            </div>
          </div>
          <iframe id="inv-preview-frame" title="모바일 청첩장 미리보기" class="w-full flex-1 border-0 bg-[#F4F1EA]" allow="autoplay; fullscreen"></iframe>
        </div>
      `;
      modal.addEventListener("click", (e) => {
        if (e.target === modal) window.closeInvitationPreview();
      });
      modal.querySelector("#inv-preview-close").addEventListener("click", () => window.closeInvitationPreview());
      modal.querySelectorAll("[data-inv-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.getAttribute("data-inv-tab");
          if (DEMOS[key]) window.openInvitationPreview(DEMOS[key].url);
        });
      });
      document.body.appendChild(modal);
      return modal;
    }

    function updateTabs(modal, activeKey) {
      modal.querySelectorAll("[data-inv-tab]").forEach((btn) => {
        const isActive = btn.getAttribute("data-inv-tab") === activeKey;
        btn.className = isActive
          ? "px-3 py-1.5 text-xs font-bold bg-neutral-950 text-[#E6C78E] transition cursor-pointer"
          : "px-3 py-1.5 text-xs font-bold bg-[#F3EFE8] text-neutral-700 hover:bg-neutral-200 transition cursor-pointer";
      });
    }

    window.openInvitationPreview = function (url) {
      const modal = ensureModal();
      const targetUrl = url || DEMOS.doree.url;
      const key = /najeon/i.test(targetUrl) ? "najeon" : "doree";
      const frame = modal.querySelector("#inv-preview-frame");
      const ext = modal.querySelector("#inv-preview-external");
      updateTabs(modal, key);
      if (ext) ext.href = targetUrl;
      if (frame) frame.src = targetUrl;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      document.body.style.overflow = "hidden";
    };

    window.closeInvitationPreview = function () {
      const modal = document.getElementById("inv-preview-modal");
      if (!modal || modal.classList.contains("hidden")) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      const frame = modal.querySelector("#inv-preview-frame");
      if (frame) frame.src = "about:blank";
      document.body.style.overflow = "";
    };

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") window.closeInvitationPreview();
    });

    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      if (a.getAttribute("data-no-modal") === "1" || a.target === "_blank") return;
      const href = a.getAttribute("href") || "";
      if (!/(pledio_invitation_demo\.html|pledio_invitation_najeon\.html)/i.test(href)) return;
      e.preventDefault();
      window.openInvitationPreview(href);
    });
  }

  function setupLuxuryMotion() {
    if (window.__pledioMotionReady) return;
    window.__pledioMotionReady = true;

    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    // 1. Top champagne-gold scroll progress bar
    let bar = document.getElementById("pledio-scroll-progress");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "pledio-scroll-progress";
      bar.setAttribute("aria-hidden", "true");
      document.body.prepend(bar);
    }

    const header = document.querySelector("header");
    const heroSlides = document.getElementById("hero-slides");

    // 2. Skip scroll-hiding on interactive editor/checkout/mypage/studio pages so forms stay immediate
    const pName = (location.pathname.split("/").pop() || "").toLowerCase();
    const skipRevealPage = /(pledio_checkout|pledio_mypage|pledio_invitation_editor|pledio_filmmaker)/.test(pName);

    let observer = null;
    const revealedSet = new WeakSet();

    function revealEl(el) {
      if (!el || revealedSet.has(el)) return;
      revealedSet.add(el);
      el.classList.add("is-in");
      if (observer) observer.unobserve(el);
    }

    function isHiddenOrModal(el) {
      if (!el) return true;
      if (el.closest("[id$='-modal'], #mobile-drawer, .hidden, .obj-panel, .my-panel, #fm-stage-wrap")) return true;
      return false;
    }

    function attachReveals(root) {
      if (skipRevealPage || !("IntersectionObserver" in window)) return;
      if (!observer) {
        observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) revealEl(entry.target);
          });
        }, { threshold: 0.04, rootMargin: "0px 0px -4% 0px" });
      }

      const scope = root || document;
      const candidates = scope.querySelectorAll(
        "main > section, main article, main details, .film-part, .film-stills figure, .scenes li, .genres li:not(.g-fairy)"
      );
      const siblingIndex = new Map();
      const vh = window.innerHeight || 800;

      candidates.forEach((el) => {
        if (el.classList.contains("pledio-reveal") || revealedSet.has(el)) return;
        if (isHiddenOrModal(el)) return;
        // Avoid double-fading sections that wrap multiple animated article cards
        if (el.tagName === "SECTION" && el.querySelectorAll("article").length >= 2) return;
        // Never hide a parent section that already contains a hidden/visible interactive form panel
        if (el.id === "objet-options-section") return;
        // Skip dynamic card grids that already animate via CSS pledioPanelIn on render/tab switch
        if (el.closest("#collection-grid, #lookbook-grid")) return;

        const parent = el.parentElement;
        const idx = siblingIndex.get(parent) || 0;
        siblingIndex.set(parent, idx + 1);
        el.style.setProperty("--pledio-delay", `${Math.min(idx, 5) * 65}ms`);
        el.classList.add("pledio-reveal");

        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 0.96) {
          requestAnimationFrame(() => revealEl(el));
        } else {
          observer.observe(el);
        }
      });
    }

    function sweepVisibleReveals() {
      if (skipRevealPage) return;
      const vh = window.innerHeight || 800;
      document.querySelectorAll(".pledio-reveal:not(.is-in)").forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 1.12) revealEl(el);
      });
    }

    let rafPending = false;
    function onScroll() {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        const y = window.scrollY || window.pageYOffset || 0;
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        bar.style.transform = `scaleX(${Math.min(1, Math.max(0, y / max)).toFixed(4)})`;
        if (header) header.classList.toggle("pledio-scrolled", y > 18);
        if (heroSlides && y < 950) {
          heroSlides.style.transform = `translate3d(0, ${Math.min(y * 0.14, 120).toFixed(1)}px, 0)`;
        }
        sweepVisibleReveals();
      });
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", sweepVisibleReveals, { passive: true });

    attachReveals(document);
    onScroll();

    // Re-stagger dynamic card grids when tabs change (collection / lookbook)
    if ("MutationObserver" in window && !skipRevealPage) {
      ["collection-grid", "lookbook-grid"].forEach((id) => {
        const grid = document.getElementById(id);
        if (!grid) return;
        const mo = new MutationObserver(() => {
          Array.from(grid.children).forEach((child, i) => {
            if (child && child.style) {
              child.style.setProperty("--pledio-delay", `${Math.min(i, 5) * 60}ms`);
            }
          });
        });
        mo.observe(grid, { childList: true });
      });
    }

    // Safety net: ensure nothing in/above view stays hidden on slow loads or headless capture
    setTimeout(sweepVisibleReveals, 900);
  }

  async function initAuth() {
    ensureToastHelper();
    setupLuxuryMotion();
    setupInvitationPreviewModal();
    ensureLoginModalExists();
    renderLoginModalContent();
    upgradeFilmmakerSaveModal();
    hookStudioBagSync();
    refreshBagBadge();

    // Check URL feedback params (?login=kakao|google, ?auth_setup=kakao|google, ?auth_error=...)
    const params = new URLSearchParams(location.search);
    const loginPrv = params.get("login");
    const setupPrv = params.get("auth_setup");
    const authErr = params.get("auth_error");

    try {
      const res = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        authState.loaded = true;
        authState.authenticated = Boolean(data.authenticated);
        authState.user = data.user || null;
        if (data.providers) authState.providers = data.providers;
        if (data.callbacks) authState.callbacks = data.callbacks;

        if (authState.authenticated) {
          try { localStorage.setItem("pledio_logged_in", "true"); } catch (e) {}

          // Merge/restore Studio Bag from Cloudflare D1
          const merged = readLocalBag();
          for (const cItem of cleanBag(data.studioBag)) {
            if (!merged.some(x => x.id === cItem.id)) merged.push(cItem);
          }
          localStorage.setItem(BAG_KEY, JSON.stringify(merged));
          if (typeof window.renderBag === "function") window.renderBag();
          // Push latest merged bag back to D1
          syncBagToCloud();
        }
      }
    } catch (e) {
      // Offline / local file:/// preview fallback
    }

    refreshBagBadge();
    updateHeaderUserUI();
    renderLoginModalContent();

    if (setupPrv === "kakao" || setupPrv === "google") {
      renderLoginModalContent(setupPrv);
      const modal = document.getElementById("login-modal");
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    } else if (loginPrv && authState.authenticated) {
      const pName = loginPrv === "kakao" ? "카카오" : "Google";
      if (typeof window.showToast === "function") {
        window.showToast(`${pName} 로그인 완료 · 환영합니다!`);
      }
    } else if (authErr && typeof window.showToast === "function") {
      window.showToast("로그인 인증 중 오류가 발생했습니다. 다시 시도해 주세요.");
    }

    if (loginPrv || setupPrv || authErr) {
      const cleanUrl = new URL(location.href);
      cleanUrl.searchParams.delete("login");
      cleanUrl.searchParams.delete("auth_setup");
      cleanUrl.searchParams.delete("auth_error");
      history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
  }

  // Resolves once the member's saved studio items have been merged into this browser.
  window.pledioAuthReady = new Promise(resolve => {
    const start = () => initAuth().finally(resolve);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  });
})();
