(function() {
  var container = document.getElementById('mockTestApp');
  if (!container) return;

  var examId = container.dataset.examId;
  var examName = container.dataset.examName;
  var pathPrefix = window.location.pathname.startsWith('/ai-certification-preparation') ? '/ai-certification-preparation' : '';
  var fetchUrl = pathPrefix + '/data/exams/' + encodeURIComponent(examId) + '/mock-pool.json';

  var STORAGE_KEY = examId + '_mock_attempt_v3';
  var LEGACY_STORAGE_KEY = examId + '_mock_attempt_v2';
  var SNAPSHOT_FIELDS = ['id', 'domain', 'difficulty', 'prompt', 'options', 'correct', 'explanation', 'questionType', 'responseCount', 'scenarioId', 'objective'];
  var LEGACY_METADATA_FIELDS = ['domain', 'difficulty', 'questionType', 'responseCount', 'scenarioId', 'objective'];
  var TOTAL_TEST_QUESTIONS = Number(container.dataset.questionCount) || 60;
  var TEST_DURATION_MINUTES = Number(container.dataset.durationMinutes) || 120;
  var PASS_PERCENT = Number(container.dataset.practicePassPercent) || 70;

  var domainQuotas = examId === 'cca-f' ? {
    'D1 Agentic Architecture & Orchestration': 16,
    'D2 Tool Design & MCP Integration': 11,
    'D3 Claude Code Configuration & Workflows': 12,
    'D4 Prompt Engineering & Structured Output': 12,
    'D5 Context Management & Reliability': 9
  } : {};

  var allQuestions = [];
  var activeAttempt = null;
  var timerInterval = null;
  var timerHidden = false;
  var exitWarningDismissed = false;
  var activeResultFilter = 'all';
  var focusBeforeModal = null;
  var attemptNotice = '';

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
  }

  function requestExamFullscreen() {
    var el = container;
    if (el.requestFullscreen) {
      return el.requestFullscreen().then(function() { return true; }).catch(function() { return false; });
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
      return Promise.resolve(true);
    } else if (el.mozRequestFullScreen) {
      el.mozRequestFullScreen();
      return Promise.resolve(true);
    } else if (el.msRequestFullscreen) {
      el.msRequestFullscreen();
      return Promise.resolve(true);
    }
    return Promise.resolve(false);
  }

  function exitExamFullscreen() {
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(function() {});
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    } else if (document.mozCancelFullScreen) {
      document.mozCancelFullScreen();
    } else if (document.msExitFullscreen) {
      document.msExitFullscreen();
    }
  }

  function toggleExamFullscreen() {
    if (isFullscreen()) {
      exitExamFullscreen();
    } else {
      requestExamFullscreen();
    }
  }

  function setupFullscreenEvents() {
    ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(function(evt) {
      document.addEventListener(evt, function() {
        var fsBtns = container.querySelectorAll('.btn-fs-toggle');
        fsBtns.forEach(function(b) {
          b.textContent = isFullscreen() ? '⛶ Exit Fullscreen' : '⛶ Fullscreen';
        });

        var banner = document.getElementById('fullscreenWarningBanner');
        if (banner) {
          if (isFullscreen() || exitWarningDismissed) {
            banner.style.display = 'none';
          } else if (activeAttempt && !activeAttempt.submitted) {
            banner.style.display = 'flex';
          }
        }
      });
    });
  }

  function setupKeyboardShortcuts() {
    window.addEventListener('keydown', function(e) {
      var modal = document.getElementById('mockSubmitModal');
      if (modal) {
        if (e.key === 'Escape') {
          closeSubmissionModal();
          e.preventDefault();
        } else if (e.key === 'Tab') {
          var controls = modal.querySelectorAll('button');
          var first = controls[0];
          var last = controls[controls.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            last.focus();
            e.preventDefault();
          } else if (!e.shiftKey && document.activeElement === last) {
            first.focus();
            e.preventDefault();
          }
        }
        return;
      }

      if (!activeAttempt || activeAttempt.submitted || activeAttempt.reviewMode) return;

      var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (['input', 'textarea', 'select', 'button'].includes(tag) || e.target.isContentEditable) return;

      // Alt+N or ArrowRight -> Next
      if ((e.altKey && (e.key === 'n' || e.key === 'N')) || (!e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowRight')) {
        var btnNext = document.getElementById('btnNext');
        if (btnNext) {
          btnNext.click();
          e.preventDefault();
        }
      }
      // Alt+P or ArrowLeft -> Previous
      else if ((e.altKey && (e.key === 'p' || e.key === 'P')) || (!e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowLeft')) {
        var btnPrev = document.getElementById('btnPrev');
        if (btnPrev) {
          btnPrev.click();
          e.preventDefault();
        }
      }
      // Alt+F -> Toggle Flag
      else if (e.altKey && (e.key === 'f' || e.key === 'F')) {
        var btnFlag = document.getElementById('btnToggleFlag');
        if (btnFlag) {
          btnFlag.click();
          e.preventDefault();
        }
      }
      // A, B, C, D or 1, 2, 3, 4 -> Select option
      else if (!e.altKey && !e.ctrlKey && !e.metaKey) {
        var key = e.key.toUpperCase();
        var map = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', 'A': 'A', 'B': 'B', 'C': 'C', 'D': 'D' };
        var optLetter = map[key];
        if (optLetter) {
          var targetRadio = container.querySelector('input[name="mockRadio"][value="' + optLetter + '"]');
          if (targetRadio && !targetRadio.checked) {
            targetRadio.checked = true;
            targetRadio.dispatchEvent(new Event('change'));
          }
        }
      }
    });
  }

  function formatScenarioHtml(text) {
    if (!text) return '';
    var escaped = escapeHtml(text);
    // Format `code` snippets
    escaped = escaped.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Format **bold**
    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // Split into paragraphs on double newline, or <br> on single newline
    var paragraphs = escaped.split(/\n\s*\n/);
    return paragraphs.map(function(p) {
      return '<p>' + p.replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function extractQuestionSections(q) {
    // 1. Explicit scenario field
    if (q.scenario && typeof q.scenario === 'string' && q.scenario.trim().length > 0) {
      return {
        topicBrief: q.topicBrief || q.scenarioTitle || (q.scenarioTag ? 'Topic Brief: ' + q.scenarioTag : 'Topic Brief & System Context'),
        roleContext: q.roleContext || 'Role: AI Systems Architect / Engineer',
        scenarioText: q.scenario.trim(),
        questionPrompt: q.prompt.trim()
      };
    }

    // 2. Format: Scenario: <Topic>. Situation: <Text>. <Question>?
    var m1 = q.prompt.match(/^Scenario:\s*(.+?)\.\s*Situation:\s*(.+?)\.\s*([A-Z][^.!?]*\?)$/is);
    if (m1) {
      return {
        topicBrief: 'Topic Brief: ' + m1[1].trim(),
        roleContext: 'Role: AI Architect Handling Claude SDK & CLI',
        scenarioText: 'Situation:\n' + m1[2].trim() + '.',
        questionPrompt: m1[3].trim()
      };
    }

    // 3. Format: "You are an engineer / architect..." or "A team / company is..."
    var m2 = q.prompt.match(/^((?:You are|An? |Your |A company|A client|In a |Consider a )[\s\S]+?\.\s*)(Which|What|How|Why|Select|Identify|Where|Choose)\b([\s\S]+)$/i);
    if (m2 && m2[1].length > 70) {
      return {
        topicBrief: q.scenarioTag ? 'Topic Brief: ' + q.scenarioTag : 'Topic Brief & Scenario Context',
        roleContext: 'Role: AI Systems Engineer / Architect',
        scenarioText: m2[1].trim(),
        questionPrompt: (m2[2] + m2[3]).trim()
      };
    }

    // 4. General question: provide domain context brief on left
    return {
      topicBrief: 'Topic Brief: ' + (q.domain || 'Claude Architecture Foundations'),
      roleContext: 'Role: Claude Certified Architect (CCAR-F)',
      scenarioText: 'You are an AI Solutions Architect designing, configuring, and troubleshooting production-grade agentic systems with the Claude Agent SDK, Claude Code CLI, and the Model Context Protocol (MCP).\n\nEvaluate the following architectural requirement according to Anthropic production best practices and deterministic safety boundaries.',
      questionPrompt: q.prompt.trim()
    };
  }

  function loadQuestions(url) {
    return fetch(url).then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  loadQuestions(fetchUrl).then(function(data) {
      if (!Array.isArray(data) || data.length < TOTAL_TEST_QUESTIONS) {
        throw new Error('The published question pool is below the practice-test minimum');
      }
      allQuestions = data;
      setupFullscreenEvents();
      setupKeyboardShortcuts();
      initApp();
    })
    .catch(function(err) {
      container.innerHTML = '<p style="color: var(--wrong-fg); padding: 1rem; border: 2px solid var(--wrong-border);">Failed to load mock exam data (' + err.message + '). Check static path.</p>';
    });

  function copySnapshotValue(value) {
    return value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
  }

  function snapshotQuestion(question) {
    var source = question || {};
    var snapshot = {};
    SNAPSHOT_FIELDS.forEach(function(field) {
      if (!Object.prototype.hasOwnProperty.call(source, field)) return;
      snapshot[field] = copySnapshotValue(source[field]);
    });
    return snapshot;
  }

  function coerceLegacyQuestion(question, liveQuestion) {
    var snapshot = snapshotQuestion(question);
    if (!liveQuestion) return snapshot;
    // A v2 body predates these declared fields; fill only metadata from the live
    // bank. Prompt, options, correct key and explanation stay frozen from v2.
    LEGACY_METADATA_FIELDS.forEach(function(field) {
      if (!Object.prototype.hasOwnProperty.call(snapshot, field) && Object.prototype.hasOwnProperty.call(liveQuestion, field)) {
        snapshot[field] = copySnapshotValue(liveQuestion[field]);
      }
    });
    return snapshot;
  }

  function showAttemptNotice(message) {
    if (!message) return;
    var notice = document.createElement('p');
    notice.className = 'mock-attempt-notice';
    notice.setAttribute('role', 'status');
    notice.style.cssText = 'color: var(--wrong-fg); padding: 1rem; border: 2px solid var(--wrong-border);';
    notice.textContent = message;
    container.insertBefore(notice, container.firstChild);
  }

  function dropSavedAttempt(message) {
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(LEGACY_STORAGE_KEY);
    attemptNotice = message;
  }

  function initApp() {
    var saved = sessionStorage.getItem(STORAGE_KEY);
    var legacySaved = false;
    if (!saved) {
      saved = sessionStorage.getItem(LEGACY_STORAGE_KEY);
      legacySaved = !!saved;
    }

    if (saved) {
      try {
        var parsed = JSON.parse(saved);
        if (parsed && parsed.examId === examId && parsed.questions && parsed.questions.length === TOTAL_TEST_QUESTIONS) {
          var currentById = new Map(allQuestions.map(function(question) { return [question.id, question]; }));
          var savedIds = parsed.questions.map(function(question) { return question && question.id; });
          var idsValid = new Set(savedIds).size === TOTAL_TEST_QUESTIONS && savedIds.every(function(id) { return !!id && currentById.has(id); });
          var needsMigration = legacySaved || parsed.schemaVersion !== 3;
          // v3 bodies are frozen; v2 bodies are coerced into a schemaVersion 3 snapshot.
          var frozenBodiesValid = needsMigration || parsed.questions.every(function(question) { return Array.isArray(question.options); });
          if (idsValid && frozenBodiesValid) {
            parsed.schemaVersion = 3;
            // Keep the saved bodies: never rebind a restored attempt to live allQuestions.
            parsed.questions = parsed.questions.map(function(question, index) {
              return needsMigration ? coerceLegacyQuestion(question, currentById.get(savedIds[index])) : snapshotQuestion(question);
            });
            parsed.flags = parsed.flags || {};
            parsed.reviewMode = !!parsed.reviewMode;
            parsed.reviewFilter = ['all', 'incomplete', 'flagged'].includes(parsed.reviewFilter) ? parsed.reviewFilter : 'all';
            activeAttempt = parsed;
            saveState();
            sessionStorage.removeItem(LEGACY_STORAGE_KEY);
          } else {
            dropSavedAttempt('Your saved practice test could not be restored (question IDs are missing or no longer published). A new test is ready.');
          }
        } else {
          dropSavedAttempt('Your saved practice test could not be restored. A new test is ready.');
        }
      } catch (e) {
        dropSavedAttempt('Your saved practice test could not be restored. A new test is ready.');
      }
    }

    if (activeAttempt) {
      if (activeAttempt.submitted) {
        renderResultsView(false);
      } else if (Date.now() >= activeAttempt.deadlineTimestamp) {
        autoSubmitExam();
      } else if (activeAttempt.reviewMode) {
        renderReviewMatrixView(false);
        startTimer();
      } else {
        renderExamView(false);
        startTimer();
      }
    } else {
      renderStartView(false);
    }
    showAttemptNotice(attemptNotice);
  }

  function shuffle(array) {
    var arr = array.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var temp = arr[i];
      arr[i] = arr[j];
      arr[j] = temp;
    }
    return arr;
  }

  function createNewAttempt() {
    var selected = [];
    activeResultFilter = 'all';

    Object.keys(domainQuotas).forEach(function(dom) {
      var quota = domainQuotas[dom];
      var pool = allQuestions.filter(function(q) {
        return q.domain && q.domain.startsWith(dom.slice(0, 2));
      });
      var shuffledPool = shuffle(pool);
      selected = selected.concat(shuffledPool.slice(0, quota));
    });

    if (selected.length < TOTAL_TEST_QUESTIONS) {
      var remaining = allQuestions.filter(function(q) {
        return !selected.some(function(s) { return s.id === q.id; });
      });
      var extraNeeded = TOTAL_TEST_QUESTIONS - selected.length;
      selected = selected.concat(shuffle(remaining).slice(0, extraNeeded));
    }

    selected = shuffle(selected);

    var now = Date.now();
    activeAttempt = {
      schemaVersion: 3,
      attemptId: 'att_' + now + '_' + Math.floor(Math.random() * 1000),
      examId: examId,
      startedAt: now,
      deadlineTimestamp: now + (TEST_DURATION_MINUTES * 60 * 1000),
      questions: selected.map(snapshotQuestion),
      answers: {},
      flags: {},
      currentIndex: 0,
      reviewFilter: 'all',
      submitted: false,
      submittedAt: null,
      timedOut: false,
      reviewMode: false
    };

    saveState();
  }

  function saveState() {
    if (activeAttempt) {
      activeAttempt.schemaVersion = 3;
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(activeAttempt));
    }
  }

  function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(function() {
      if (!activeAttempt || activeAttempt.submitted) {
        clearInterval(timerInterval);
        return;
      }
      var remainingMs = activeAttempt.deadlineTimestamp - Date.now();
      if (remainingMs <= 0) {
        clearInterval(timerInterval);
        autoSubmitExam();
      } else {
        updateTimerDisplay(remainingMs);
      }
    }, 1000);
  }

  function updateTimerDisplay(remainingMs) {
    var timerEls = container.querySelectorAll('.mockTimer');
    if (!timerEls.length) return;
    if (timerHidden) {
      timerEls.forEach(function(el) {
        el.textContent = '⏱ Hidden';
        el.style.color = 'var(--muted)';
        el.style.fontWeight = 'normal';
      });
      return;
    }
    var totalSec = Math.max(0, Math.floor(remainingMs / 1000));
    var hrs = Math.floor(totalSec / 3600);
    var mins = Math.floor((totalSec % 3600) / 60);
    var secs = totalSec % 60;

    var formatted = (hrs < 10 ? '0' + hrs : hrs) + ':' +
                    (mins < 10 ? '0' + mins : mins) + ':' +
                    (secs < 10 ? '0' + secs : secs);

    timerEls.forEach(function(el) {
      el.textContent = '⏱ ' + formatted;
      if (totalSec <= 300) el.textContent += ' · Under 5m';
      else if (totalSec <= 600) el.textContent += ' · Under 10m';
      if (totalSec < 300) {
        el.style.color = 'var(--wrong-fg)';
        el.style.fontWeight = 'bold';
      } else {
        el.style.color = 'var(--accent)';
        el.style.fontWeight = 'bold';
      }
    });
  }

  function renderStartView(moveFocus) {
    var html = '';
    html += '<div class="question-card" style="text-align: center; padding: 2.5rem;">';
    html += '  <h2 id="mockViewHeading" tabindex="-1" style="margin-top: 0;">' + escapeHtml(examName) + ' practice test</h2>';
    html += '  <p style="max-width: 680px; margin: 1rem auto; color: var(--muted);">';
    html += '    Take an exam-inspired practice test. Answers, explanations, domains, and difficulty indicators stay hidden until you submit.';
    html += '  </p>';
    html += '  <div style="display: flex; justify-content: center; gap: 1.5rem; flex-wrap: wrap; margin: 1.5rem 0;">';
    html += '    <div style="border: 2px solid var(--border); padding: 1rem; border-radius: 4px; min-width: 140px; background: var(--bg);">';
    html += '      <div style="font-size: 1.8rem; font-family: var(--font-heading); font-weight: bold; color: var(--accent);">' + TOTAL_TEST_QUESTIONS + '</div>';
    html += '      <div style="font-size: 0.85rem; color: var(--muted);">Questions</div>';
    html += '    </div>';
    html += '    <div style="border: 2px solid var(--border); padding: 1rem; border-radius: 4px; min-width: 140px; background: var(--bg);">';
    html += '      <div style="font-size: 1.8rem; font-family: var(--font-heading); font-weight: bold; color: var(--accent);">' + TEST_DURATION_MINUTES + 'm</div>';
    html += '      <div style="font-size: 0.85rem; color: var(--muted);">Time Limit</div>';
    html += '    </div>';
    html += '    <div style="border: 2px solid var(--border); padding: 1rem; border-radius: 4px; min-width: 140px; background: var(--bg);">';
    html += '      <div style="font-size: 1.8rem; font-family: var(--font-heading); font-weight: bold; color: var(--accent);">' + PASS_PERCENT + '%</div>';
    html += '      <div style="font-size: 0.85rem; color: var(--muted);">Practice Target</div>';
    html += '    </div>';
    html += '  </div>';

    html += '  <div style="max-width: 580px; margin: 1.25rem auto 1.75rem; text-align: left; background: var(--code-bg); border: 1px solid var(--border); padding: 1rem 1.25rem; border-radius: 3px; font-size: 0.88rem;">';
    html += '    <strong>Practice test features:</strong>';
    html += '    <ul style="margin: 0.5rem 0 0 1.2rem; padding: 0;">';
    html += '      <li>Optional fullscreen view with a return button if you exit it.</li>';
    html += '      <li>Flag for review button (<code>Alt+F</code>) to mark questions for later review.</li>';
    html += '      <li>Question review screen for all ' + TOTAL_TEST_QUESTIONS + ' items.</li>';
    html += '      <li>Keyboard shortcuts: <code>Alt+N</code> (Next), <code>Alt+P</code> (Previous), <code>A</code>–<code>D</code> (Select option).</li>';
    html += '      <li>Post-exam interactive filters to isolate incorrect and correct answers.</li>';
    html += '    </ul>';
    html += '  </div>';

    html += '  <button id="btnStartExam" class="reveal-btn" style="font-size: 1.1rem; padding: 0.75rem 2.25rem;">Start Practice Test ►</button>';
    html += '</div>';

    container.innerHTML = html;
    if (moveFocus) document.getElementById('mockViewHeading').focus();

    document.getElementById('btnStartExam').addEventListener('click', function() {
      createNewAttempt();
      requestExamFullscreen();
      renderExamView(true);
      startTimer();
    });
  }

  function renderExamView(moveFocus) {
    if (activeAttempt.reviewMode) {
      renderReviewMatrixView(moveFocus);
      return;
    }

    var idx = activeAttempt.currentIndex;
    var q = activeAttempt.questions[idx];
    var total = TOTAL_TEST_QUESTIONS;
    var answeredCount = Object.keys(activeAttempt.answers).length;
    var isFlagged = !!(activeAttempt.flags && activeAttempt.flags[q.id]);
    var reviewFilter = activeAttempt.reviewFilter || 'all';
    var reviewIndices = activeAttempt.questions.map(function(question, index) { return { question: question, index: index }; }).filter(function(item) {
      if (reviewFilter === 'incomplete') return !activeAttempt.answers[item.question.id];
      if (reviewFilter === 'flagged') return !!activeAttempt.flags[item.question.id];
      return true;
    }).map(function(item) { return item.index; });
    var previousIndex = reviewIndices.filter(function(index) { return index < idx; }).pop();
    var nextIndex = reviewIndices.find(function(index) { return index > idx; });

    var html = '';

    // Fullscreen Warning Banner
    var showWarning = !isFullscreen() && !exitWarningDismissed;
    html += '<div id="fullscreenWarningBanner" class="fullscreen-warning-banner" style="display: ' + (showWarning ? 'flex' : 'none') + ';">';
    html += '  <div><strong>Fullscreen is off.</strong> Your practice test continues normally. You can return to fullscreen at any time.</div>';
    html += '  <div style="display: flex; gap: 0.5rem; align-items: center;">';
    html += '    <button id="btnBannerReEnterFs" class="btn-fs-toggle" style="background: var(--card);">Re-enter Fullscreen</button>';
    html += '    <button id="btnBannerDismiss" style="background: none; border: none; cursor: pointer; color: var(--wrong-fg); font-weight: bold; font-size: 1.1rem;" title="Dismiss warning">✕</button>';
    html += '  </div>';
    html += '</div>';

    // Sticky Top Proctor Bar
    html += '<div class="proctor-bar">';
    html += '  <div class="proctor-meta">';
    html += '    <strong>' + escapeHtml(examName) + '</strong>';
    html += '    <span style="color: var(--muted);">Question ' + (idx + 1) + ' of ' + total + '</span>';
    html += '    <span style="color: var(--muted);">·</span>';
    html += '    <span class="mock-answer-count" style="color: var(--muted);">' + answeredCount + ' answered · ' + (total - answeredCount) + ' unanswered</span>';
    if (reviewFilter !== 'all') html += '    <span class="review-pill">Reviewing ' + (reviewFilter === 'incomplete' ? 'incomplete' : 'flagged') + ' questions</span>';
    html += '  </div>';

    html += '  <div class="proctor-actions">';
    html += '    <button id="btnToggleFlag" class="btn-flag ' + (isFlagged ? 'flagged' : '') + '" title="Flag question for review (Alt+F)">';
    html += '      <span>' + (isFlagged ? '⚑ Flagged for Review' : '⚐ Flag for Review') + '</span>';
    html += '    </button>';
    html += '    <button id="btnToggleFs" class="btn-fs-toggle" title="Toggle Fullscreen">' + (isFullscreen() ? '⛶ Exit Fullscreen' : '⛶ Fullscreen') + '</button>';
    html += '    <div style="display: flex; align-items: center; gap: 0.35rem; background: var(--bg); border: 1px solid var(--border); padding: 0.2rem 0.5rem; border-radius: 3px;">';
    html += '      <div class="mockTimer" role="timer" aria-live="off" style="font-family: var(--font-heading); font-size: 1rem; color: var(--accent); font-weight: bold; min-width: 75px; text-align: center;">⏱ --:--</div>';
    html += '      <button id="btnToggleHideTimer" type="button" style="background: none; border: none; font-size: 0.75rem; color: var(--muted); cursor: pointer; text-decoration: underline; padding: 0;" title="Toggle timer visibility">[' + (timerHidden ? 'Show' : 'Hide') + ']</button>';
    html += '    </div>';
    html += '    <button id="btnReviewScreenTop" class="reveal-btn" style="background: var(--code-bg); color: var(--fg); border: 2px solid var(--border); padding: 0.35rem 0.8rem; font-size: 0.85rem;">Review Screen ▤</button>';
    html += '    <button id="btnEndExam" class="reveal-btn" style="background: var(--wrong-border); padding: 0.35rem 0.8rem; font-size: 0.85rem;">End Exam</button>';
    html += '  </div>';
    html += '</div>';

    var sections = extractQuestionSections(q);

    // Two-Section Pearson VUE Split Layout: Left ~30% Topic Brief, Right ~70% Question
    html += '<div class="exam-split-layout">';

    // Left Section: Topic Brief & Scenario Context
    html += '  <aside class="exam-scenario-pane" aria-label="Topic Brief & System Context">';
    html += '    <div class="exam-scenario-header">';
    html += '      <span class="exam-scenario-badge">' + escapeHtml(sections.topicBrief) + '</span>';
    html += '      <span class="exam-scenario-role">' + escapeHtml(sections.roleContext) + '</span>';
    html += '    </div>';
    html += '    <div class="exam-scenario-content">';
    html += '      ' + formatScenarioHtml(sections.scenarioText);
    html += '    </div>';
    html += '  </aside>';

    // Right Section: Question & Options
    html += '  <main class="exam-question-pane">';
    html += '    <div class="question-header">';
    html += '      <span class="question-domain">Question ' + (idx + 1) + ' of ' + total + '</span>';
    html += '    </div>';
    html += '    <h2 id="mockViewHeading" tabindex="-1" class="question-prompt" style="font-size: 1.1rem; line-height: 1.5; margin-bottom: 1.5rem;">';
    html += '      ' + escapeHtml(sections.questionPrompt);
    html += '    </h2>';

    html += '    <div class="options-list" role="radiogroup" aria-label="Answers for question ' + (idx + 1) + '">';
    var currentAnswer = activeAttempt.answers[q.id];
    activeAttempt.strikeouts = activeAttempt.strikeouts || {};
    var currentStrikes = activeAttempt.strikeouts[q.id] || [];
    q.options.forEach(function(opt) {
      var optKey = opt.id || opt.key;
      var isChecked = currentAnswer === optKey ? 'checked' : '';
      var isStruck = currentStrikes.indexOf(optKey) !== -1;
      html += '    <div class="option-row" style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.6rem;">';
      html += '      <label class="option-label" style="flex: 1; margin-bottom: 0; ' + (isStruck ? 'opacity: 0.45; text-decoration: line-through;' : '') + '">';
      html += '        <input type="radio" name="mockRadio" value="' + optKey + '" ' + isChecked + '>';
      html += '        <span class="option-letter">' + optKey + '.</span>';
      html += '        <span>' + escapeHtml(opt.text) + '</span>';
      html += '      </label>';
      html += '      <button type="button" class="btn-strikeout" data-opt="' + optKey + '" title="Strike out option (eliminate distractor)" style="background: none; border: 1px solid var(--border); border-radius: 3px; font-size: 0.75rem; color: var(--muted); cursor: pointer; padding: 0.35rem 0.5rem;" aria-label="Strike out option ' + optKey + '">' + (isStruck ? 'Undo ✕' : '✕') + '</button>';
      html += '    </div>';
    });
    html += '    </div>';

    // Bottom Navigation Bar
    html += '    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-top: 1.75rem; border-top: 1px dashed var(--border); padding-top: 1.25rem;">';
    if (previousIndex !== undefined) {
      html += '      <button id="btnPrev" class="reveal-btn">◄ Previous [Alt+P]</button>';
    } else {
      html += '      <div></div>';
    }

    html += '      <div style="font-family: var(--font-heading); font-size: 0.85rem; color: var(--muted);">';
    html += '        Progress: ' + Math.round(((idx + 1) / total) * 100) + '% &nbsp;(' + answeredCount + '/' + total + ')';
    html += '      </div>';

    if (nextIndex !== undefined) {
      html += '      <button id="btnNext" class="reveal-btn">Next ► [Alt+N]</button>';
    } else {
      html += '      <button id="btnFinish" class="reveal-btn" style="background: var(--accent); color: var(--accent-contrast);">Review Screen ▤</button>';
    }

    html += '    </div>';
    html += '  </main>';
    html += '</div>';

    container.innerHTML = html;
    if (moveFocus) document.getElementById('mockViewHeading').focus();

    // Re-trigger timer update immediately so timer doesn't display --:--
    var remainingMs = activeAttempt.deadlineTimestamp - Date.now();
    updateTimerDisplay(remainingMs);

    // Banner handlers
    var btnBannerReEnterFs = document.getElementById('btnBannerReEnterFs');
    if (btnBannerReEnterFs) {
      btnBannerReEnterFs.addEventListener('click', function() {
        requestExamFullscreen();
      });
    }
    var btnBannerDismiss = document.getElementById('btnBannerDismiss');
    if (btnBannerDismiss) {
      btnBannerDismiss.addEventListener('click', function() {
        exitWarningDismissed = true;
        var b = document.getElementById('fullscreenWarningBanner');
        if (b) b.style.display = 'none';
      });
    }

    // Toggle Flag
    var btnToggleFlag = document.getElementById('btnToggleFlag');
    if (btnToggleFlag) {
      btnToggleFlag.addEventListener('click', function() {
        activeAttempt.flags = activeAttempt.flags || {};
        activeAttempt.flags[q.id] = !activeAttempt.flags[q.id];
        saveState();
        var flaggedNow = activeAttempt.flags[q.id];
        if (flaggedNow) {
          btnToggleFlag.classList.add('flagged');
          btnToggleFlag.querySelector('span').textContent = '⚑ Flagged for Review';
        } else {
          btnToggleFlag.classList.remove('flagged');
          btnToggleFlag.querySelector('span').textContent = '⚐ Flag for Review';
        }
      });
    }

    // Toggle Fullscreen
    var btnToggleFs = document.getElementById('btnToggleFs');
    if (btnToggleFs) {
      btnToggleFs.addEventListener('click', function() {
        toggleExamFullscreen();
      });
    }

    // Toggle Hide Timer
    var btnToggleHideTimer = document.getElementById('btnToggleHideTimer');
    if (btnToggleHideTimer) {
      btnToggleHideTimer.addEventListener('click', function() {
        timerHidden = !timerHidden;
        var remainingMs = activeAttempt.deadlineTimestamp - Date.now();
        updateTimerDisplay(remainingMs);
        btnToggleHideTimer.textContent = '[' + (timerHidden ? 'Show' : 'Hide') + ']';
      });
    }

    // Strikeout distractor toggle
    container.querySelectorAll('.btn-strikeout').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.preventDefault();
        var optKey = this.dataset.opt;
        activeAttempt.strikeouts = activeAttempt.strikeouts || {};
        var arr = activeAttempt.strikeouts[q.id] || [];
        var idxInArr = arr.indexOf(optKey);
        if (idxInArr !== -1) {
          arr.splice(idxInArr, 1);
        } else {
          arr.push(optKey);
        }
        activeAttempt.strikeouts[q.id] = arr;
        saveState();
        renderExamView(false);
      });
    });

    // Radio change
    container.querySelectorAll('input[name="mockRadio"]').forEach(function(radio) {
      radio.addEventListener('change', function() {
        activeAttempt.answers[q.id] = this.value;
        saveState();
        var answeredNow = Object.keys(activeAttempt.answers).length;
        var metaEl = container.querySelector('.mock-answer-count');
        if (metaEl) metaEl.textContent = answeredNow + ' answered · ' + (total - answeredNow) + ' unanswered';
      });
    });

    // Navigation buttons
    var btnPrev = document.getElementById('btnPrev');
    if (btnPrev) {
      btnPrev.addEventListener('click', function() {
        if (previousIndex !== undefined) {
          activeAttempt.currentIndex = previousIndex;
          saveState();
          renderExamView(true);
        }
      });
    }

    var btnNext = document.getElementById('btnNext');
    if (btnNext) {
      btnNext.addEventListener('click', function() {
        if (nextIndex !== undefined) {
          activeAttempt.currentIndex = nextIndex;
          saveState();
          renderExamView(true);
        }
      });
    }

    var btnFinish = document.getElementById('btnFinish');
    if (btnFinish) {
      btnFinish.addEventListener('click', function() {
        activeAttempt.reviewMode = true;
        saveState();
        renderReviewMatrixView(true);
      });
    }

    var btnReviewScreenTop = document.getElementById('btnReviewScreenTop');
    if (btnReviewScreenTop) {
      btnReviewScreenTop.addEventListener('click', function() {
        activeAttempt.reviewMode = true;
        saveState();
        renderReviewMatrixView(true);
      });
    }

    document.getElementById('btnEndExam').addEventListener('click', function() {
      showSubmissionModal();
    });
  }

  function renderReviewMatrixView(moveFocus) {
    activeAttempt.reviewMode = true;
    saveState();

    var total = TOTAL_TEST_QUESTIONS;
    var answeredCount = Object.keys(activeAttempt.answers).length;
    var unansweredCount = total - answeredCount;
    var flaggedCount = 0;
    activeAttempt.questions.forEach(function(q) {
      if (activeAttempt.flags && activeAttempt.flags[q.id]) flaggedCount++;
    });

    var html = '';

    // Sticky Top Proctor Bar
    html += '<div class="proctor-bar">';
    html += '  <div class="proctor-meta">';
    html += '    <strong>Question Review Screen</strong>';
    html += '    <span style="color: var(--muted);">·</span>';
    html += '    <span style="color: var(--muted);">' + answeredCount + ' / ' + total + ' Answered</span>';
    html += '  </div>';

    html += '  <div class="proctor-actions">';
    html += '    <button id="btnToggleFsReview" class="btn-fs-toggle" title="Toggle Fullscreen">' + (isFullscreen() ? '⛶ Exit Fullscreen' : '⛶ Fullscreen') + '</button>';
    html += '    <div style="display: flex; align-items: center; gap: 0.35rem; background: var(--bg); border: 1px solid var(--border); padding: 0.2rem 0.5rem; border-radius: 3px;">';
    html += '      <div class="mockTimer" role="timer" aria-live="off" style="font-family: var(--font-heading); font-size: 1rem; color: var(--accent); font-weight: bold; min-width: 75px; text-align: center;">⏱ --:--</div>';
    html += '      <button id="btnToggleHideTimerReview" type="button" style="background: none; border: none; font-size: 0.75rem; color: var(--muted); cursor: pointer; text-decoration: underline; padding: 0;" title="Toggle timer visibility">[' + (timerHidden ? 'Show' : 'Hide') + ']</button>';
    html += '    </div>';
    html += '    <button id="btnReturnToQuestionTop" class="reveal-btn" style="background: var(--code-bg); color: var(--fg); border: 2px solid var(--border); padding: 0.35rem 0.8rem; font-size: 0.85rem;">Return to Question ' + (activeAttempt.currentIndex + 1) + ' ◄</button>';
    html += '    <button id="btnEndExamReview" class="reveal-btn" style="background: var(--wrong-border); padding: 0.35rem 0.8rem; font-size: 0.85rem;">End Exam</button>';
    html += '  </div>';
    html += '</div>';

    // Review Container
    html += '<div class="question-card">';
    html += '  <div class="review-matrix-header">';
    html += '    <div>';
    html += '      <h2 id="mockViewHeading" tabindex="-1" style="margin: 0 0 0.25rem 0;">Question Review Matrix</h2>';
    html += '      <p class="muted" style="margin: 0; font-size: 0.88rem;">Review your answers or flagged questions before final submission. Click any question to open it.</p>';
    html += '    </div>';
    html += '    <div class="review-stats-pills">';
    html += '      <span class="review-pill"><strong>' + answeredCount + '</strong> Answered</span>';
    html += '      <span class="review-pill ' + (unansweredCount > 0 ? 'highlight-unanswered' : '') + '"><strong>' + unansweredCount + '</strong> Unanswered</span>';
    html += '      <span class="review-pill ' + (flaggedCount > 0 ? 'highlight-flagged' : '') + '"><strong>' + flaggedCount + '</strong> Flagged ⚑</span>';
    html += '    </div>';
    html += '  </div>';

    // Review Actions Toolbar
    html += '  <div class="review-actions-bar">';
    html += '    <button id="btnReviewAll" class="filter-btn">Review All Questions (Q1)</button>';
    html += '    <button id="btnReviewIncomplete" class="filter-btn ' + (unansweredCount > 0 ? 'filter-incorrect' : '') + '">Review Incomplete (' + unansweredCount + ')</button>';
    html += '    <button id="btnReviewFlagged" class="filter-btn">Review Flagged (' + flaggedCount + ' ⚑)</button>';
    html += '    <button id="btnReturnToCurrent" class="filter-btn">Return to Question ' + (activeAttempt.currentIndex + 1) + '</button>';
    html += '    <button id="btnSubmitFromReview" class="reveal-btn" style="margin-left: auto; background: var(--correct-border);">Submit Final Exam ✓</button>';
    html += '  </div>';

    // Matrix Quick Chips Grid (1..60)
    html += '  <h3 style="font-size: 0.95rem; margin: 1.5rem 0 0.5rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em;">Quick Jump Matrix:</h3>';
    html += '  <div class="review-matrix-grid">';
    activeAttempt.questions.forEach(function(q, i) {
      var isAns = activeAttempt.answers && !!activeAttempt.answers[q.id];
      var isFlg = activeAttempt.flags && !!activeAttempt.flags[q.id];
      var cls = isAns ? 'answered' : 'unanswered';
      if (isFlg) cls += ' flagged';
      var title = 'Question ' + (i + 1) + ': ' + (isAns ? 'Answered' : 'Unanswered') + (isFlg ? ' (Flagged)' : '');
      html += '    <button type="button" class="matrix-chip ' + cls + '" data-index="' + i + '" aria-label="' + title + '">';
      html += '      ' + (i + 1);
      html += '    </button>';
    });
    html += '  </div>';

    // Full Detailed Table
    html += '  <h3 style="font-size: 0.95rem; margin: 1.75rem 0 0.5rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em;">Detailed Question List:</h3>';
    html += '  <div class="review-table-wrapper">';
    html += '    <table class="review-table">';
    html += '      <thead><tr><th style="width: 70px;">#</th><th>Status</th><th style="width: 120px;">Flagged</th><th style="width: 140px; text-align: center;">Action</th></tr></thead>';
    html += '      <tbody>';
    activeAttempt.questions.forEach(function(q, i) {
      var userAns = activeAttempt.answers && activeAttempt.answers[q.id];
      var isFlg = activeAttempt.flags && !!activeAttempt.flags[q.id];
      html += '        <tr>';
      html += '          <td><strong>Question ' + (i + 1) + '</strong></td>';
      if (userAns) {
        html += '          <td><span style="color: var(--correct-fg); font-weight: bold;">✓ Answered (' + userAns + ')</span></td>';
      } else {
        html += '          <td><span style="color: var(--wrong-fg); font-weight: bold;">⚠️ Incomplete / Unanswered</span></td>';
      }
      html += '          <td>' + (isFlg ? '<span style="color: #ca8a04; font-weight: bold;">⚑ Flagged</span>' : '<span style="color: var(--muted);">-</span>') + '</td>';
      html += '          <td style="text-align: center;"><button class="filter-btn btn-jump" data-index="' + i + '" style="padding: 0.25rem 0.6rem; min-height: 32px; font-size: 0.8rem;">Open Question</button></td>';
      html += '        </tr>';
    });
    html += '      </tbody>';
    html += '    </table>';
    html += '  </div>';

    html += '</div>';

    container.innerHTML = html;
    if (moveFocus) document.getElementById('mockViewHeading').focus();

    var remainingMs = activeAttempt.deadlineTimestamp - Date.now();
    updateTimerDisplay(remainingMs);

    // Event listeners
    var btnToggleFsReview = document.getElementById('btnToggleFsReview');
    if (btnToggleFsReview) {
      btnToggleFsReview.addEventListener('click', function() {
        toggleExamFullscreen();
      });
    }

    var btnToggleHideTimerReview = document.getElementById('btnToggleHideTimerReview');
    if (btnToggleHideTimerReview) {
      btnToggleHideTimerReview.addEventListener('click', function() {
        timerHidden = !timerHidden;
        var remainingMs = activeAttempt.deadlineTimestamp - Date.now();
        updateTimerDisplay(remainingMs);
        btnToggleHideTimerReview.textContent = '[' + (timerHidden ? 'Show' : 'Hide') + ']';
      });
    }

    function jumpTo(idx, filter) {
      activeAttempt.reviewMode = false;
      activeAttempt.currentIndex = idx;
      activeAttempt.reviewFilter = filter || 'all';
      saveState();
      renderExamView(true);
    }

    container.querySelectorAll('.matrix-chip').forEach(function(chip) {
      chip.addEventListener('click', function() {
        var idx = Number(this.dataset.index);
        jumpTo(idx);
      });
    });

    container.querySelectorAll('.btn-jump').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var idx = Number(this.dataset.index);
        jumpTo(idx);
      });
    });

    var btnReturnToQuestionTop = document.getElementById('btnReturnToQuestionTop');
    if (btnReturnToQuestionTop) {
      btnReturnToQuestionTop.addEventListener('click', function() {
        jumpTo(activeAttempt.currentIndex);
      });
    }

    var btnReturnToCurrent = document.getElementById('btnReturnToCurrent');
    if (btnReturnToCurrent) {
      btnReturnToCurrent.addEventListener('click', function() {
        jumpTo(activeAttempt.currentIndex);
      });
    }

    var btnReviewAll = document.getElementById('btnReviewAll');
    if (btnReviewAll) {
      btnReviewAll.addEventListener('click', function() {
        jumpTo(0);
      });
    }

    var btnReviewIncomplete = document.getElementById('btnReviewIncomplete');
    if (btnReviewIncomplete) {
      btnReviewIncomplete.addEventListener('click', function() {
        var firstUnans = -1;
        for (var i = 0; i < total; i++) {
          var q = activeAttempt.questions[i];
          if (!activeAttempt.answers || !activeAttempt.answers[q.id]) {
            firstUnans = i;
            break;
          }
        }
        if (firstUnans >= 0) {
          jumpTo(firstUnans, 'incomplete');
        } else {
          alert('All questions have been answered!');
        }
      });
    }

    var btnReviewFlagged = document.getElementById('btnReviewFlagged');
    if (btnReviewFlagged) {
      btnReviewFlagged.addEventListener('click', function() {
        var firstFlagged = -1;
        for (var i = 0; i < total; i++) {
          var q = activeAttempt.questions[i];
          if (activeAttempt.flags && activeAttempt.flags[q.id]) {
            firstFlagged = i;
            break;
          }
        }
        if (firstFlagged >= 0) {
          jumpTo(firstFlagged, 'flagged');
        } else {
          alert('No questions are currently flagged for review.');
        }
      });
    }

    var btnSubmitFromReview = document.getElementById('btnSubmitFromReview');
    if (btnSubmitFromReview) {
      btnSubmitFromReview.addEventListener('click', function() {
        showSubmissionModal();
      });
    }

    var btnEndExamReview = document.getElementById('btnEndExamReview');
    if (btnEndExamReview) {
      btnEndExamReview.addEventListener('click', function() {
        showSubmissionModal();
      });
    }
  }

  function showSubmissionModal() {
    closeSubmissionModal(false);
    focusBeforeModal = document.activeElement;

    var total = TOTAL_TEST_QUESTIONS;
    var answeredCount = Object.keys(activeAttempt.answers).length;
    var unansweredCount = total - answeredCount;
    var flaggedCount = 0;
    activeAttempt.questions.forEach(function(q) {
      if (activeAttempt.flags && activeAttempt.flags[q.id]) flaggedCount++;
    });

    var modal = document.createElement('div');
    modal.id = 'mockSubmitModal';
    modal.className = 'mock-modal-overlay';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'modalTitle');

    var html = '';
    html += '<div class="mock-modal-dialog">';
    html += '  <h3 id="modalTitle" style="margin-top: 0; font-family: var(--font-heading); font-size: 1.25rem;">Confirm Exam Submission</h3>';
    html += '  <p style="color: var(--muted); font-size: 0.9rem; margin-bottom: 1rem;">Are you sure you want to finalize and submit your practice exam?</p>';

    html += '  <div style="background: var(--code-bg); border: 1px solid var(--border); padding: 0.85rem 1rem; border-radius: 3px; font-family: var(--font-heading); font-size: 0.88rem; margin-bottom: 1rem;">';
    html += '    <div>Total Questions: <strong>' + total + '</strong></div>';
    html += '    <div style="color: var(--correct-fg);">Answered: <strong>' + answeredCount + '</strong></div>';
    html += '    <div style="color: ' + (unansweredCount > 0 ? 'var(--wrong-fg)' : 'inherit') + ';">Unanswered: <strong>' + unansweredCount + '</strong></div>';
    html += '    <div style="color: ' + (flaggedCount > 0 ? '#ca8a04' : 'inherit') + ';">Flagged for Review: <strong>' + flaggedCount + '</strong></div>';
    html += '  </div>';

    if (unansweredCount > 0) {
      html += '  <div style="background: var(--wrong-bg); color: var(--wrong-fg); border-left: 4px solid var(--wrong-border); padding: 0.65rem 0.85rem; font-size: 0.85rem; margin-bottom: 1rem;">';
      html += '    ⚠️ <strong>Warning:</strong> You have ' + unansweredCount + ' unanswered question(s). Unanswered questions will receive zero points.';
      html += '  </div>';
    }

    if (flaggedCount > 0) {
      html += '  <div style="background: #fef08a; color: #854d0e; border-left: 4px solid #ca8a04; padding: 0.65rem 0.85rem; font-size: 0.85rem; margin-bottom: 1rem;">';
      html += '    ⚑ <strong>Notice:</strong> You still have ' + flaggedCount + ' question(s) flagged for review.';
      html += '  </div>';
    }

    html += '  <p style="font-size: 0.85rem; color: var(--muted);">Once submitted, answers cannot be altered and your full performance report will be generated.</p>';

    html += '  <div class="mock-modal-actions">';
    html += '    <button id="btnModalCancel" class="reveal-btn" style="background: var(--code-bg); color: var(--fg); border: 2px solid var(--border);">Return to Exam</button>';
    html += '    <button id="btnModalConfirm" class="reveal-btn" style="background: var(--correct-border);">Submit Final Exam ✓</button>';
    html += '  </div>';
    html += '</div>';

    modal.innerHTML = html;
    container.appendChild(modal);

    document.getElementById('btnModalCancel').focus();

    document.getElementById('btnModalCancel').addEventListener('click', function() {
      closeSubmissionModal();
    });

    document.getElementById('btnModalConfirm').addEventListener('click', function() {
      closeSubmissionModal(false);
      submitExam(false);
    });
  }

  function closeSubmissionModal(restoreFocus) {
    var modal = document.getElementById('mockSubmitModal');
    if (modal && modal.parentNode) {
      modal.parentNode.removeChild(modal);
    }
    if (restoreFocus !== false && focusBeforeModal && document.contains(focusBeforeModal)) focusBeforeModal.focus();
    focusBeforeModal = null;
  }

  function autoSubmitExam() {
    closeSubmissionModal(false);
    if (!activeAttempt.submitted) {
      submitExam(true);
    }
  }

  function submitExam(timedOut) {
    if (activeAttempt.submitted) return;
    if (timerInterval) clearInterval(timerInterval);
    activeAttempt.submitted = true;
    activeAttempt.submittedAt = Date.now();
    activeAttempt.timedOut = !!timedOut || activeAttempt.submittedAt >= activeAttempt.deadlineTimestamp;
    activeAttempt.reviewMode = false;
    saveState();
    if (isFullscreen()) {
      exitExamFullscreen();
    }
    renderResultsView(true);
  }

  function renderResultsView(moveFocus) {
    var correctCount = 0;
    var domainStats = {};

    activeAttempt.questions.forEach(function(q) {
      var dom = q.domain || 'Other';
      if (!domainStats[dom]) {
        domainStats[dom] = { total: 0, correct: 0 };
      }
      domainStats[dom].total++;

      var userAns = activeAttempt.answers && activeAttempt.answers[q.id];
      if (userAns === q.correct) {
        correctCount++;
        domainStats[dom].correct++;
      }
    });

    var incorrectCount = TOTAL_TEST_QUESTIONS - correctCount;
    var scorePercent = Math.round((correctCount / TOTAL_TEST_QUESTIONS) * 100);
    var isPassed = scorePercent >= PASS_PERCENT;
    var elapsedSeconds = Math.max(0, Math.floor((Math.min(activeAttempt.submittedAt, activeAttempt.deadlineTimestamp) - activeAttempt.startedAt) / 1000));
    var elapsedMinutes = Math.floor(elapsedSeconds / 60);
    var elapsedRemainder = String(elapsedSeconds % 60).padStart(2, '0');

    var html = '';
    html += '<div class="question-card" style="border-left: 6px solid ' + (isPassed ? 'var(--correct-border)' : 'var(--wrong-border)') + ';">';
    html += '  <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem;">';
    html += '    <div>';
    html += '      <span class="tag" style="background: ' + (isPassed ? 'var(--correct-border)' : 'var(--wrong-border)') + '; color: #fff;">';
    html += '        ' + (isPassed ? 'PRACTICE PASS' : 'PRACTICE FAIL') + ' (Threshold: ' + PASS_PERCENT + '%)';
    html += '      </span>';
    html += '      <h2 id="mockViewHeading" tabindex="-1" style="margin-top: 0.5rem; margin-bottom: 0.25rem;">Practice score: ' + correctCount + ' / ' + TOTAL_TEST_QUESTIONS + ' (' + scorePercent + '%)</h2>';
    html += '      <p class="muted">' + (activeAttempt.timedOut ? 'Time expired; your answers were submitted automatically. ' : '') + 'Time used: ' + elapsedMinutes + ':' + elapsedRemainder + '. This raw practice percentage is not an official scaled exam score.</p>';
    html += '    </div>';
    html += '    <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">';
    html += '      <button id="btnRetake" class="reveal-btn">Retake Exam ↻</button>';
    html += '      <button id="btnShare" class="reveal-btn" style="background: var(--code-bg); color: var(--fg); border: 2px solid var(--border);">Copy Full Review 📋</button>';
    html += '    </div>';
    html += '  </div>';

    // Domain Breakdown
    html += '  <h3>Domain Breakdown</h3>';
    html += '  <table>';
    html += '    <thead><tr><th>Domain</th><th>Questions</th><th>Correct</th><th>Score</th></tr></thead>';
    html += '    <tbody>';
    Object.keys(domainStats).forEach(function(dom) {
      var st = domainStats[dom];
      var pct = Math.round((st.correct / st.total) * 100);
      html += '      <tr>';
      html += '        <td>' + escapeHtml(dom) + '</td>';
      html += '        <td>' + st.total + '</td>';
      html += '        <td>' + st.correct + '</td>';
      html += '        <td><strong style="color: ' + (pct >= PASS_PERCENT ? 'var(--correct-fg)' : 'var(--wrong-fg)') + ';">' + pct + '%</strong></td>';
      html += '      </tr>';
    });
    html += '    </tbody>';
    html += '  </table>';

    // Interactive Question Filter Toolbar
    html += '  <h3>Question Review &amp; Analysis</h3>';
    html += '  <p class="muted" style="margin-top: -0.25rem; font-size: 0.9rem;">Filter questions below to review your errors, isolate weak spots, and examine detailed explanations.</p>';
    html += '  <div class="results-filter-toolbar" role="toolbar" aria-label="Question review filter">';
    html += '    <button id="filterAll" class="filter-btn ' + (activeResultFilter === 'all' ? 'active' : '') + '" aria-pressed="' + (activeResultFilter === 'all') + '">';
    html += '      All Questions <span class="filter-badge" style="background: var(--border); color: #fff;">' + TOTAL_TEST_QUESTIONS + '</span>';
    html += '    </button>';
    html += '    <button id="filterIncorrect" class="filter-btn filter-incorrect ' + (activeResultFilter === 'incorrect' ? 'active' : '') + '" aria-pressed="' + (activeResultFilter === 'incorrect') + '">';
    html += '      ✗ Incorrect Only <span class="filter-badge" style="background: var(--wrong-border); color: #fff;">' + incorrectCount + '</span>';
    html += '    </button>';
    html += '    <button id="filterCorrect" class="filter-btn filter-correct ' + (activeResultFilter === 'correct' ? 'active' : '') + '" aria-pressed="' + (activeResultFilter === 'correct') + '">';
    html += '      ✓ Correct Only <span class="filter-badge" style="background: var(--correct-border); color: #fff;">' + correctCount + '</span>';
    html += '    </button>';
    html += '  </div>';

    // Container for dynamic question cards
    html += '  <div id="resultsQuestionsContainer" style="display: flex; flex-direction: column; gap: 1rem;"></div>';
    html += '</div>';

    container.innerHTML = html;
    if (moveFocus) document.getElementById('mockViewHeading').focus();

    renderFilteredResults();

    document.getElementById('filterAll').addEventListener('click', function() {
      activeResultFilter = 'all';
      updateFilterButtons();
      renderFilteredResults();
    });

    document.getElementById('filterIncorrect').addEventListener('click', function() {
      activeResultFilter = 'incorrect';
      updateFilterButtons();
      renderFilteredResults();
    });

    document.getElementById('filterCorrect').addEventListener('click', function() {
      activeResultFilter = 'correct';
      updateFilterButtons();
      renderFilteredResults();
    });

    document.getElementById('btnRetake').addEventListener('click', function() {
      sessionStorage.removeItem(STORAGE_KEY);
      activeAttempt = null;
      renderStartView(true);
    });

    document.getElementById('btnShare').addEventListener('click', function() {
      var button = this;
      var text = [
        examName + ' — full practice test review',
        'Score: ' + correctCount + '/' + TOTAL_TEST_QUESTIONS + ' (' + scorePercent + '%)',
        'Practice target: ' + PASS_PERCENT + '% · Time used: ' + elapsedMinutes + ':' + elapsedRemainder,
        'This is a practice score, not an official scaled exam score.',
        ''
      ];
      activeAttempt.questions.forEach(function(q, index) {
        var chosen = activeAttempt.answers[q.id];
        text.push('Question ' + (index + 1) + ': ' + q.prompt);
        q.options.forEach(function(option) {
          var marks = [];
          if (option.id === q.correct) marks.push('Correct answer');
          if (option.id === chosen) marks.push('Your answer');
          text.push('  ' + option.id + '. ' + option.text + (marks.length ? ' [' + marks.join('; ') + ']' : ''));
        });
        if (!chosen) text.push('  Your answer: Not answered');
        text.push('Explanation:');
        text.push(formatExplanationForShare(q.explanation), '');
      });
      var report = text.join('\n');
      function downloadReport() {
        var url = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
        var link = document.createElement('a');
        link.href = url;
        link.download = examId + '-practice-review.txt';
        container.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
        button.textContent = 'Full review downloaded ✓';
      }
      if (navigator.clipboard) {
        navigator.clipboard.writeText(report).then(function() {
          button.textContent = 'Full review copied ✓';
        }).catch(function() {
          downloadReport();
        });
      } else {
        downloadReport();
      }
    });
  }

  function updateFilterButtons() {
    var allBtn = document.getElementById('filterAll');
    var incBtn = document.getElementById('filterIncorrect');
    var corBtn = document.getElementById('filterCorrect');
    if (!allBtn || !incBtn || !corBtn) return;

    allBtn.classList.toggle('active', activeResultFilter === 'all');
    allBtn.setAttribute('aria-pressed', activeResultFilter === 'all');

    incBtn.classList.toggle('active', activeResultFilter === 'incorrect');
    incBtn.setAttribute('aria-pressed', activeResultFilter === 'incorrect');

    corBtn.classList.toggle('active', activeResultFilter === 'correct');
    corBtn.setAttribute('aria-pressed', activeResultFilter === 'correct');
  }

  function renderFilteredResults() {
    var listContainer = document.getElementById('resultsQuestionsContainer');
    if (!listContainer) return;

    var filtered = [];
    activeAttempt.questions.forEach(function(q, i) {
      var userAns = activeAttempt.answers && activeAttempt.answers[q.id];
      var isRight = userAns === q.correct;
      if (activeResultFilter === 'all' ||
         (activeResultFilter === 'incorrect' && !isRight) ||
         (activeResultFilter === 'correct' && isRight)) {
        filtered.push({ question: q, index: i, userAns: userAns, isRight: isRight });
      }
    });

    if (filtered.length === 0) {
      if (activeResultFilter === 'incorrect') {
        listContainer.innerHTML = '<div style="padding: 1.5rem; text-align: center; background: var(--code-bg); border: 2px dashed var(--correct-border); border-radius: 4px;">🎉 <strong>Outstanding!</strong> You answered every question correctly in this test.</div>';
      } else {
        listContainer.innerHTML = '<div style="padding: 1.5rem; text-align: center; background: var(--code-bg); border: 1px dashed var(--border); border-radius: 4px;">No questions match this filter.</div>';
      }
      return;
    }

    var html = '';
    filtered.forEach(function(item) {
      var q = item.question;
      var i = item.index;
      var userAns = item.userAns || 'None';
      var isRight = item.isRight;
      var isFlg = activeAttempt.flags && !!activeAttempt.flags[q.id];

      html += '<div style="border: 2px solid ' + (isRight ? 'var(--border)' : 'var(--wrong-border)') + '; padding: 1.25rem; border-radius: 4px; background: var(--bg);">';
      html += '  <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; font-size: 0.85rem; color: var(--muted); margin-bottom: 0.75rem;">';
      html += '    <span><strong>Q' + (i + 1) + '</strong> of ' + TOTAL_TEST_QUESTIONS + ' &nbsp;·&nbsp; ' + escapeHtml(q.domain) + ' &nbsp;·&nbsp; [' + (q.difficulty || 'intermediate') + ']</span>';
      html += '    <div style="display: flex; gap: 0.5rem; align-items: center;">';
      if (isFlg) {
        html += '      <span style="background: #fef08a; color: #854d0e; padding: 0.1rem 0.4rem; border-radius: 2px; font-weight: bold; font-size: 0.78rem;">⚑ Flagged during test</span>';
      }
      html += '      <span style="font-weight: bold; padding: 0.15rem 0.5rem; border-radius: 2px; color: #fff; background: ' + (isRight ? 'var(--correct-border)' : 'var(--wrong-border)') + ';">' + (isRight ? '✓ Correct' : userAns === 'None' ? 'Not answered' : '✗ Incorrect') + '</span>';
      html += '    </div>';
      html += '  </div>';

      html += '  <div style="font-weight: 600; font-size: 1.02rem; margin-bottom: 0.75rem; line-height: 1.5;">' + escapeHtml(q.prompt) + '</div>';

      html += '  <ol class="result-options" aria-label="All answer choices for question ' + (i + 1) + '">';
      q.options.forEach(function(option) {
        var selected = option.id === userAns;
        var correct = option.id === q.correct;
        var cls = correct ? 'is-correct' : selected ? 'is-incorrect-selection' : '';
        html += '    <li class="result-option ' + cls + '"><span><strong>' + escapeHtml(option.id) + '.</strong> ' + escapeHtml(option.text) + '</span>';
        if (correct) html += ' <strong class="result-option-status">✓ Correct answer' + (selected ? ' · Your answer' : '') + '</strong>';
        else if (selected) html += ' <strong class="result-option-status">✗ Your answer</strong>';
        html += '</li>';
      });
      html += '  </ol>';

      html += formatExplanation(q.explanation);
      html += '</div>';
    });

    listContainer.innerHTML = html;
  }

  function formatExplanation(raw) {
    var lines = String(raw || 'No explanation available.').replace(/\r\n?/g, '\n').trim().split(/\n+/);
    var html = '<section class="result-explanation" aria-label="Explanation"><h4>Explanation</h4>';
    var inList = false;

    lines.forEach(function(rawLine) {
      var line = rawLine.trim().replace(/^\*\*Rationale:\*\*\s*/, '');
      if (!line) return;

      var isPoint = /^[-*]\s+/.test(line);
      if (isPoint && !inList) {
        html += '<ul class="result-explanation-points">';
        inList = true;
      } else if (!isPoint && inList) {
        html += '</ul>';
        inList = false;
      }

      if (isPoint) {
        html += '<li>' + formatExplanationInline(line.replace(/^[-*]\s+/, '')) + '</li>';
      } else if (/^Refs?:\s*/i.test(line)) {
        html += '<p class="result-explanation-references"><strong>References:</strong> ' + formatExplanationInline(line.replace(/^Refs?:\s*/i, '')) + '</p>';
      } else {
        html += '<p>' + formatExplanationInline(line) + '</p>';
      }
    });

    if (inList) html += '</ul>';
    return html + '</section>';
  }

  function formatExplanationInline(raw) {
    // Keep source wording while turning its small Markdown subset into readable text.
    var withoutLinkUrls = stripExplanationLinkUrls(raw);
    var codeSpans = [];
    var formatted = escapeHtml(withoutLinkUrls)
      .replace(/```/g, function() {
        var index = codeSpans.push('<code>```</code>') - 1;
        return '\u0001' + index + '\u0001';
      })
      .replace(/`([^`]+)`/g, function(match, code) {
        var index = codeSpans.push('<code>' + code + '</code>') - 1;
        return '\u0001' + index + '\u0001';
      })
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1<em>$2</em>');
    return formatted.replace(/\u0001(\d+)\u0001/g, function(match, index) {
      return codeSpans[Number(index)];
    });
  }

  function formatExplanationForShare(raw) {
    return String(raw || 'No explanation available.')
      .replace(/^\*\*Rationale:\*\*\s*/i, '')
      .replace(/^Refs?:\s*/gim, 'References: ')
      .split('\n')
      .map(function(line) {
        return '  ' + stripExplanationLinkUrls(line)
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/^_([^_]+)_/, '$1');
      })
      .join('\n');
  }

  function stripExplanationLinkUrls(raw) {
    return raw.replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g, '$1');
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
})();
