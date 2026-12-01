const profileMenuButton = document.querySelector("#profile-menu-button");
const profileMenu = document.querySelector("#profile-menu");
const profileDialog = document.querySelector("#profile-dialog");
const availabilityDialog = document.querySelector("#availability-dialog");
const enrollDialog = document.querySelector("#enroll-dialog");
const createDialog = document.querySelector("#create-dialog");
const scheduleDialog = document.querySelector("#schedule-dialog");
const scheduleForm = document.querySelector("#schedule-form");
const scheduleMonth = document.querySelector("#schedule-month");
const scheduleSuggestions = document.querySelector("#schedule-suggestions");
const scheduleManualDate = document.querySelector("#schedule-manual-date");
const scheduleOverlapWarning = document.querySelector(
  "#schedule-overlap-warning",
);
const scheduleOverrideButton = document.querySelector(
  "#schedule-override-button",
);
const eventList = document.querySelector("#event-list");
const eventCount = document.querySelector("#event-count");
const emptyState = document.querySelector("#empty-state");
const profileName = document.querySelector("#profile-name");
const profileAvatar = document.querySelector("#profile-avatar");
const dashboardHeading = document.querySelector("#dashboard-heading");
const profileUnavailable = document.querySelector("#profile-unavailable");
const availabilityForm = document.querySelector("#availability-form");
const unavailableDateList = document.querySelector("#unavailable-date-list");
const availabilityStatus = document.querySelector("#availability-status");
const userId = window.localStorage.getItem("reachingRootsUserId");
let events = [];
let schedulingEventId = null;
let pendingScheduleOverride = null;
let unavailableDates = [];

function openDialog(dialog) {
  dialog.showModal();
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character],
  );
}

function renderAttendeeTooltip(attendees, singularLabel, pluralLabel) {
  const names = (Array.isArray(attendees) ? attendees : []).filter(
    (name) => typeof name === "string" && name.trim(),
  );
  const countLabel = `${names.length} ${
    names.length === 1 ? singularLabel : pluralLabel
  }`;
  if (names.length === 0) return escapeHtml(countLabel);

  const accessibleLabel = `${countLabel}. Impacted attendees: ${names.join(", ")}`;
  return `<span class="attendee-count" tabindex="0" aria-label="${escapeHtml(accessibleLabel)}">${escapeHtml(countLabel)}<span class="attendee-tooltip" role="tooltip">${names.map(escapeHtml).join("<br>")}</span></span>`;
}

async function readJsonResponse(response, fallbackMessage) {
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || fallbackMessage);
  }
  return result;
}

function formatEventDate(event) {
  if (!event.eventDate) {
    return {
      day: "--",
      month: "TBD",
      details: "Date and time will be determined later.",
    };
  }

  const eventDate = String(event.eventDate).slice(0, 10);
  const date = new Date(`${eventDate}T${event.eventTime || "00:00"}`);
  return {
    day: date.getDate().toString().padStart(2, "0"),
    month: date.toLocaleDateString("en-US", {month: "short"}).toUpperCase(),
    details: date.toLocaleDateString("en-US", {
      dateStyle: "full",
      timeStyle: event.eventTime ? "short" : undefined,
    }),
  };
}

function renderEvents() {
  eventCount.textContent = `${events.length} event${events.length === 1 ? "" : "s"}`;
  emptyState.classList.toggle("is-hidden", events.length !== 0);
  eventList.classList.toggle("is-hidden", events.length === 0);
  eventList.replaceChildren(
    ...events.map((event) => {
      const date = formatEventDate(event);
      const host = [event.hostFirstName, event.hostLastName]
        .filter(Boolean)
        .join(" ");
      const card = document.createElement("article");
      card.className = "event-card";
      card.innerHTML = `
        <div class="event-date"><strong>${escapeHtml(date.day)}</strong><span>${escapeHtml(date.month)}</span></div>
        <div class="event-details">
          <span class="event-type">${event.userIsHost ? "Hosted event" : "Community event"}</span>
          <h3>${escapeHtml(event.title)}</h3>
          <p>${escapeHtml(date.details)}</p>
          <p>${escapeHtml(event.location || "Location will be determined later.")}</p>
          <div class="event-meta">
            <span class="host-line">Hosted by ${escapeHtml(host || "Reaching Roots member")}</span>
            <span class="host-line">Attendees Enrolled: ${escapeHtml(event.attendees || "None yet")}</span>
          </div>
          ${
            event.userIsHost
              ? `<div class="event-meta">
                   <span class="host-line">Enrollment Code: ${escapeHtml(event.enrollmentCode)}</span>
                 </div>`
              : ""
          }
        </div>
        ${
          event.userIsHost
            ? `<button class="event-action-button" type="button" data-schedule-event="${escapeHtml(event.id)}">Set Date and Location</button>`
            : `<button class="text-button" type="button" data-remove-event="${escapeHtml(event.id)}">Leave Event</button>`
        }
      `;
      return card;
    }),
  );
}

function renderSuggestions(suggestions) {
  const suggestionDetailsUnavailable =
    suggestions.locations.some(
      (location) =>
        !Array.isArray(location.contributingAttendees) ||
        !Array.isArray(location.agePriorityAttendees) ||
        typeof location.keyFactor !== "string",
    ) || suggestions.dates.some((date) => typeof date.keyFactor !== "string");
  scheduleSuggestions.innerHTML = `
    <p class="eyebrow">Suggested dates</p>
    <div class="suggestion-list">
      ${
        suggestions.dates
          .map(
            (date) =>
              `<label>
                <input type="radio" name="eventDate" value="${escapeHtml(date.date)}" />
                <span>
                  <strong>${escapeHtml(date.date)}</strong>
                  <strong class="suggestion-factor">Key Factor: ${escapeHtml(typeof date.keyFactor === "string" ? date.keyFactor : "Participant Availability")}</strong>
                  <small>${escapeHtml(date.explanation)}</small>
                </span>
              </label>`,
          )
          .join("") || "<p>No available dates were found in this month.</p>"
      }
    </div>
    <p class="suggestion-note">
      Available dates are shown in calendar order, not ranked by a date score.
    </p>
    <p class="eyebrow">Suggested locations</p>
    <div class="suggestion-list">
      ${
        suggestions.locations
          .map((location) => {
            const contributingAttendees = Array.isArray(
              location.contributingAttendees,
            )
              ? location.contributingAttendees
              : [];
            const agePriorityAttendees = Array.isArray(
              location.agePriorityAttendees,
            )
              ? location.agePriorityAttendees
              : [];
            const contributingExplanation = contributingAttendees.length
              ? ` This score includes ${renderAttendeeTooltip(contributingAttendees, "participant", "participants")} with known locations.`
              : "";
            const agePriorityExplanation = agePriorityAttendees.length
              ? ` A small age priority is applied to ${renderAttendeeTooltip(agePriorityAttendees, "older participant", "older participants")}.`
              : "";
            const locationKeyFactor =
              typeof location.keyFactor === "string"
                ? location.keyFactor
                : typeof location.explanation === "string" &&
                    location.explanation.includes(
                      "No participant location data.",
                    )
                  ? "General Location Suggestion"
                  : "Participant Travel Distance";
            return `<label>
                <input type="radio" name="locationId" value="${escapeHtml(location.id)}" required />
                <span>
                  <strong>${escapeHtml(location.city)}, ${escapeHtml(location.state)}</strong>
                  <strong class="suggestion-factor">
                    Key Factor: ${escapeHtml(locationKeyFactor)}
                  </strong>
                  <small>${escapeHtml(location.explanation)}${contributingExplanation}${agePriorityExplanation}</small>
                </span>
              </label>`;
          })
          .join("") || "<p>No participant locations are available yet.</p>"
      }
    </div>
    ${
      suggestionDetailsUnavailable
        ? '<p class="suggestion-note">Some suggestion details are missing from the server response. Restart the app to load the updated suggestions.</p>'
        : ""
    }
  `;
}

function clearScheduleOverride() {
  pendingScheduleOverride = null;
  scheduleOverlapWarning.textContent = "";
  scheduleOverlapWarning.hidden = true;
  scheduleOverrideButton.hidden = true;
}

async function saveSchedule(schedule, overrideUnavailable = false) {
  const scheduleStatus = document.querySelector("#schedule-status");
  scheduleStatus.textContent = "";
  try {
    const response = await fetch(`/api/events/${schedulingEventId}/schedule`, {
      method: "PATCH",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        userId,
        ...schedule,
        overrideUnavailable,
      }),
    });
    const result = await response.json();
    if (
      response.status === 409 &&
      result.code === "UNAVAILABLE_DATE_CONFLICT" &&
      !overrideUnavailable
    ) {
      pendingScheduleOverride = schedule;
      scheduleOverlapWarning.textContent = `${result.error} You can save anyway if you accept the conflict.`;
      scheduleOverlapWarning.hidden = false;
      scheduleOverrideButton.hidden = false;
      return;
    }
    if (!response.ok) {
      throw new Error(result.error || "Unable to update the event schedule.");
    }
    clearScheduleOverride();
    scheduleDialog.close();
    await loadEvents();
  } catch (error) {
    scheduleStatus.textContent = error.message;
  }
}

async function loadSuggestions() {
  const month = scheduleMonth.value || scheduleManualDate.value.slice(0, 7);
  if (!schedulingEventId || !month) return;
  scheduleSuggestions.replaceChildren();
  try {
    const suggestions = await fetch(
      `/api/events/${schedulingEventId}/suggestions?userId=${encodeURIComponent(userId)}&month=${encodeURIComponent(month)}`,
    ).then((response) =>
      readJsonResponse(response, "Unable to calculate suggestions."),
    );
    renderSuggestions(suggestions);
  } catch (error) {
    document.querySelector("#schedule-status").textContent = error.message;
  }
}

async function loadEvents() {
  if (!userId) {
    document.querySelector("#enroll-status").textContent =
      "Login before viewing or joining events.";
    return;
  }

  try {
    events = await fetch(
      `/api/events?userId=${encodeURIComponent(userId)}`,
    ).then((response) => readJsonResponse(response, "Unable to load events."));
    renderEvents();
  } catch (error) {
    emptyState.textContent = error.message;
    emptyState.classList.remove("is-hidden");
  }
}

async function loadUserProfile() {
  if (!userId) return;
  try {
    const profile = await fetch(
      `/api/users/${encodeURIComponent(userId)}/profile`,
    ).then((response) =>
      readJsonResponse(response, "Unable to load your profile."),
    );
    const fullName = `${profile.firstName} ${profile.lastName}`.trim();
    profileName.textContent = fullName;
    profileAvatar.textContent =
      `${profile.firstName[0] || ""}${profile.lastName[0] || ""}`.toUpperCase();
    dashboardHeading.textContent = `Good morning, ${profile.firstName}.`;
    document.querySelector("#profile-first-name").value = profile.firstName;
    document.querySelector("#profile-last-name").value = profile.lastName;
  } catch (error) {
    document.querySelector("#profile-status").textContent = error.message;
  }
}

function renderUnavailableDates() {
  unavailableDateList.replaceChildren(
    ...unavailableDates.map((date) => {
      const item = document.createElement("div");
      item.className = "unavailable-date-item";
      item.innerHTML = `
        <span>${escapeHtml(date)}</span>
        <button type="button" class="text-button" data-remove-unavailable="${escapeHtml(date)}">Remove</button>
      `;
      return item;
    }),
  );
}

async function loadAvailability() {
  if (!userId) return;
  try {
    const result = await fetch(
      `/api/users/${encodeURIComponent(userId)}/availability`,
    ).then((response) =>
      readJsonResponse(response, "Unable to load availability."),
    );
    unavailableDates = result.unavailable.map((entry) =>
      String(entry.unavailable).slice(0, 10),
    );
    renderUnavailableDates();
  } catch (error) {
    availabilityStatus.textContent = error.message;
  }
}

profileMenuButton.addEventListener("click", () => {
  profileMenu.hidden = !profileMenu.hidden;
  profileMenuButton.setAttribute("aria-expanded", String(!profileMenu.hidden));
});

document.querySelector("#edit-profile-button").addEventListener("click", () => {
  profileMenu.hidden = true;
  profileMenuButton.setAttribute("aria-expanded", "false");
  document.querySelector("#profile-status").textContent = "";
  openDialog(profileDialog);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".site-nav")) {
    profileMenu.hidden = true;
    profileMenuButton.setAttribute("aria-expanded", "false");
  }
});

document.querySelector("#enroll-button").addEventListener("click", () => {
  document.querySelector("#enroll-status").textContent = "";
  openDialog(enrollDialog);
});

document.querySelector("#create-button").addEventListener("click", () => {
  document.querySelector("#create-status").textContent = "";
  openDialog(createDialog);
});

document.querySelector("#availability-button").addEventListener("click", () => {
  availabilityStatus.textContent = "";
  loadAvailability();
  openDialog(availabilityDialog);
});

document
  .querySelector("#add-unavailable-button")
  .addEventListener("click", () => {
    const date = profileUnavailable.value;
    if (!date) return;
    if (!unavailableDates.includes(date)) {
      unavailableDates.push(date);
      unavailableDates.sort();
      renderUnavailableDates();
    }
    profileUnavailable.value = "";
  });

unavailableDateList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-unavailable]");
  if (!button) return;
  unavailableDates = unavailableDates.filter(
    (date) => date !== button.dataset.removeUnavailable,
  );
  renderUnavailableDates();
});

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

document
  .querySelector("#enroll-form")
  .addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const code = new FormData(form).get("code").toString().trim();
    try {
      await fetch("/api/events/enroll", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({userId, enrollmentCode: code}),
      }).then((response) =>
        readJsonResponse(response, "Unable to enroll in the event."),
      );
      form.reset();
      enrollDialog.close();
      await loadEvents();
    } catch (error) {
      document.querySelector("#enroll-status").textContent = error.message;
    }
  });

document
  .querySelector("#create-form")
  .addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const title = new FormData(form).get("title");
    try {
      const result = await fetch("/api/events", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({userId, title}),
      }).then((response) =>
        readJsonResponse(response, "Unable to create the event."),
      );
      form.reset();
      document.querySelector("#create-status").textContent =
        `Event created. Enrollment code: ${result.enrollmentCode}`;
      await loadEvents();
    } catch (error) {
      document.querySelector("#create-status").textContent = error.message;
    }
  });

document
  .querySelector("#profile-form")
  .addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const firstName = formData.get("firstName");
    const lastName = formData.get("lastName");
    profileName.textContent = `${firstName} ${lastName}`.trim();
    profileAvatar.textContent =
      `${firstName[0] || ""}${lastName[0] || ""}`.toUpperCase();
    dashboardHeading.textContent = `Good morning, ${firstName}.`;
    document.querySelector("#profile-status").textContent = "Profile updated.";
  });

availabilityForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await fetch(`/api/users/${encodeURIComponent(userId)}/availability`, {
      method: "PATCH",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({unavailable: unavailableDates}),
    }).then((response) =>
      readJsonResponse(response, "Unable to update availability."),
    );
    availabilityStatus.textContent = "Unavailable dates updated.";
  } catch (error) {
    availabilityStatus.textContent = error.message;
  }
});

eventList.addEventListener("click", async (event) => {
  const scheduleButton = event.target.closest("[data-schedule-event]");
  if (scheduleButton) {
    schedulingEventId = scheduleButton.dataset.scheduleEvent;
    document.querySelector("#schedule-status").textContent = "";
    scheduleManualDate.value = "";
    clearScheduleOverride();
    scheduleSuggestions.replaceChildren();
    if (scheduleMonth.value) loadSuggestions();
    openDialog(scheduleDialog);
    return;
  }
  const button = event.target.closest("[data-remove-event]");
  if (!button) return;
  try {
    await fetch(`/api/events/${button.dataset.removeEvent}/participants`, {
      method: "DELETE",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({userId}),
    }).then((response) =>
      readJsonResponse(response, "Unable to leave the event."),
    );
    await loadEvents();
  } catch (error) {
    document.querySelector("#enroll-status").textContent = error.message;
  }
});

scheduleMonth.addEventListener("change", loadSuggestions);

scheduleForm.addEventListener("input", clearScheduleOverride);
scheduleForm.addEventListener("change", clearScheduleOverride);

scheduleManualDate.addEventListener("input", () => {
  if (scheduleManualDate.value) {
    scheduleSuggestions
      .querySelectorAll('input[name="eventDate"]')
      .forEach((input) => {
        input.checked = false;
      });
  }
});

scheduleManualDate.addEventListener("change", () => {
  if (!scheduleMonth.value) loadSuggestions();
});

scheduleSuggestions.addEventListener("change", (event) => {
  if (event.target.matches('input[name="eventDate"]')) {
    scheduleManualDate.value = "";
  }
});

scheduleForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const scheduleStatus = document.querySelector("#schedule-status");
  scheduleStatus.textContent = "";
  const form = event.currentTarget;
  const formData = new FormData(form);
  const suggestedDate = formData.get("eventDate");
  const eventDate =
    scheduleManualDate.value ||
    (typeof suggestedDate === "string" ? suggestedDate : "");
  const locationId = formData.get("locationId");
  if (!eventDate) {
    scheduleStatus.textContent =
      "Choose a suggested date or enter a manual date.";
    return;
  }
  if (typeof locationId !== "string" || !locationId) {
    scheduleStatus.textContent = "Choose a suggested location.";
    return;
  }
  clearScheduleOverride();
  await saveSchedule({eventDate, locationId});
});

scheduleOverrideButton.addEventListener("click", async () => {
  if (!pendingScheduleOverride) return;
  const schedule = pendingScheduleOverride;
  clearScheduleOverride();
  await saveSchedule(schedule, true);
});

loadUserProfile();
loadEvents();
