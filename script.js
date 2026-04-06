document.addEventListener("DOMContentLoaded", function () {
  const hamburger = document.getElementById("hamburger");
  const navMenu = document.getElementById("nav-menu");

  hamburger.addEventListener("click", function () {
    navMenu.classList.toggle("active");
    hamburger.classList.toggle("active");
  });

  // Close menu when a link is clicked (for mobile)
  const navLinks = document.querySelectorAll("#nav-menu a");
  navLinks.forEach((link) => {
    link.addEventListener("click", function () {
      navMenu.classList.remove("active");
      hamburger.classList.remove("active");
    });
  });

  // Countdown Timer
  function updateCountdown() {
    const weddingDate = new Date("2026-04-12T00:00:00").getTime();
    const now = new Date().getTime();
    const timeRemaining = weddingDate - now;

    console.log("Wedding date timestamp:", weddingDate);
    console.log("Current timestamp:", now);
    console.log("Time remaining:", timeRemaining);

    if (timeRemaining <= 0) {
      // Wedding day has arrived or passed
      document.querySelector(".countdown-container").style.display = "none";
      document.getElementById("congratulation").style.display = "block";
      return;
    }

    const days = Math.floor(timeRemaining / (1000 * 60 * 60 * 24));
    const hours = Math.floor(
      (timeRemaining % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
    );
    const minutes = Math.floor(
      (timeRemaining % (1000 * 60 * 60)) / (1000 * 60),
    );

    document.getElementById("days").textContent = days;
    document.getElementById("hours").textContent = hours;
    document.getElementById("minutes").textContent = minutes;
    console.log(
      "Updated DOM: days =",
      days,
      "hours =",
      hours,
      "minutes =",
      minutes,
    );
    document.getElementById("congratulation").style.display = "none";
    document.querySelector(".countdown-container").style.display = "flex";
  }

  // Update countdown on page load
  updateCountdown();

  // Update countdown every second for real-time update
  setInterval(updateCountdown, 1000);
});
