// For browsers in which the game cannot start: an empty page would explain nothing.
// Written in the oldest language there is, and on its own, so that it runs where the game does not.
window.addEventListener('load', function () {
  setTimeout(function () {
    var root = document.getElementById('root');
    if (!root || root.firstChild) return;
    var page = document.createElement('main');
    page.className = 'pause sorry';
    var lines = [
      ['המשחק לא נפתח. נסו לרענן את הדף.', 'rtl'],
      ['אם זה לא עוזר, הדפדפן ישן מדי: עדכנו אותו, או פתחו את הקישור במכשיר אחר.', 'rtl'],
      ['The game did not open. If reloading does not help, this browser is too old. Please update it or use another device.', 'ltr'],
    ];
    for (var i = 0; i < lines.length; i++) {
      var line = document.createElement('p');
      line.textContent = lines[i][0];
      line.dir = lines[i][1];
      page.appendChild(line);
    }
    var again = document.createElement('button');
    again.className = 'btn';
    again.textContent = 'רענון · Reload';
    again.onclick = function () {
      location.reload();
    };
    page.appendChild(again);
    root.appendChild(page);
  }, 2500);
});
