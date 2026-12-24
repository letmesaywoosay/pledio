// 샘플 영상 페이지: 유튜브 영상 연결
// 각 페이지의 <div id="film-player" data-youtube=""> 에 유튜브 영상 ID(11자리)를 넣으면 재생 버튼이 나타나고,
// 장면 사진을 누르면 그 장면부터 재생됩니다. 비어 있으면 "영상 준비 중" 안내가 보입니다.
(function () {
  const player = document.getElementById("film-player");
  if (!player) return;
  const id = (player.dataset.youtube || "").trim();
  if (!/^[\w-]{11}$/.test(id)) return;
  const title = player.dataset.title;

  function play(start) {
    const frame = document.createElement("iframe");
    frame.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&playsinline=1&start=" + start;
    frame.title = title + " 샘플 영상";
    frame.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    player.replaceChildren(frame);
    frame.focus({ preventScroll: true });
  }

  const soon = document.getElementById("film-soon");
  if (soon) soon.remove();

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "film-play";
  btn.setAttribute("aria-label", title + " 영상 재생");
  btn.innerHTML = '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5v17l14-8.5z"/></svg></span>';
  btn.addEventListener("click", () => play(0));
  player.appendChild(btn);

  document.querySelectorAll(".film-stills [data-start]").forEach((fig) => {
    const img = fig.querySelector("img");
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", fig.querySelector("time").textContent + " 장면부터 재생: " + img.alt);
    img.replaceWith(b);
    b.appendChild(img);
    b.addEventListener("click", () => {
      play(Number(fig.dataset.start));
      player.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    });
  });
})();
