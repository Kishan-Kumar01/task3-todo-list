(() => {
  'use strict';

  const STORAGE_KEY = 'taskflow.tasks.v1';
  const FILTER_KEY = 'taskflow.filter.v1';

  const elements = {
    form: document.querySelector('#task-form'),
    input: document.querySelector('#task-input'),
    priority: document.querySelector('#task-priority'),
    dueDate: document.querySelector('#task-date'),
    list: document.querySelector('#task-list'),
    emptyState: document.querySelector('#empty-state'),
    emptyTitle: document.querySelector('#empty-title'),
    emptyCopy: document.querySelector('#empty-copy'),
    remaining: document.querySelector('#remaining-count'),
    allCount: document.querySelector('#all-count'),
    clearCompleted: document.querySelector('#clear-completed'),
    filterTabs: [...document.querySelectorAll('.filter-tab')],
    toast: document.querySelector('#toast')
  };

  const safeRead = (key, fallback, validate) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key));
      return validate(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  };

  let tasks = safeRead(STORAGE_KEY, [], value =>
    Array.isArray(value) && value.every(task =>
      task && typeof task.id === 'string' &&
      typeof task.text === 'string' &&
      typeof task.completed === 'boolean'
    )
  );
  let currentFilter = safeRead(FILTER_KEY, 'all', value =>
    ['all', 'active', 'completed'].includes(value)
  );
  let toastTimer;

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      localStorage.setItem(FILTER_KEY, JSON.stringify(currentFilter));
    } catch (error) {
      showToast('Could not save. Browser storage may be full.');
      console.error('Taskflow storage error:', error);
    }
  };

  const makeId = () => (window.crypto?.randomUUID?.() ||
    `task-${Date.now()}-${Math.random().toString(16).slice(2)}`);

  const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  const formatDate = value => {
    if (!value) return '';
    const date = new Date(`${value}T00:00:00`);
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
  };

  const isOverdue = task => task.dueDate &&
    task.dueDate < new Date().toISOString().slice(0, 10) && !task.completed;

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elements.toast.classList.remove('is-visible'), 2200);
  }

  function visibleTasks() {
    if (currentFilter === 'active') return tasks.filter(task => !task.completed);
    if (currentFilter === 'completed') return tasks.filter(task => task.completed);
    return tasks;
  }

  function render() {
    const activeCount = tasks.filter(task => !task.completed).length;
    const completedCount = tasks.length - activeCount;
    const shown = visibleTasks();

    elements.list.innerHTML = shown.map(task => {
      const priority = ['low', 'medium', 'high'].includes(task.priority) ? task.priority : 'normal';
      const priorityMarkup = priority !== 'normal'
        ? `<span class="priority priority-${priority}">${priority} priority</span>` : '';
      const dateMarkup = task.dueDate
        ? `<span class="due-date ${isOverdue(task) ? 'is-overdue' : ''}">${isOverdue(task) ? 'Overdue · ' : 'Due '}${escapeHTML(formatDate(task.dueDate))}</span>` : '';

      return `
        <li class="task-item ${task.completed ? 'is-completed' : ''}" data-id="${escapeHTML(task.id)}">
          <input class="task-check" type="checkbox" data-action="toggle"
            aria-label="${task.completed ? 'Mark as active' : 'Mark as completed'}: ${escapeHTML(task.text)}"
            ${task.completed ? 'checked' : ''}>
          <div class="task-content">
            <div class="task-title">${escapeHTML(task.text)}</div>
            <div class="task-meta">${priorityMarkup}${dateMarkup}</div>
          </div>
          <div class="task-actions">
            <button class="icon-button" type="button" data-action="edit" aria-label="Edit task: ${escapeHTML(task.text)}" title="Edit">✎</button>
            <button class="icon-button delete" type="button" data-action="delete" aria-label="Delete task: ${escapeHTML(task.text)}" title="Delete">×</button>
          </div>
        </li>`;
    }).join('');

    elements.allCount.textContent = tasks.length;
    elements.remaining.innerHTML = `<strong>${activeCount}</strong> ${activeCount === 1 ? 'task' : 'tasks'} left to do`;
    elements.clearCompleted.disabled = completedCount === 0;

    elements.filterTabs.forEach(tab => {
      const active = tab.dataset.filter === currentFilter;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    const isEmpty = shown.length === 0;
    elements.emptyState.hidden = !isEmpty;
    elements.list.hidden = isEmpty;

    if (isEmpty && tasks.length > 0) {
      elements.emptyTitle.textContent = currentFilter === 'active' ? 'All caught up!' : 'Nothing here just yet.';
      elements.emptyCopy.textContent = currentFilter === 'active'
        ? 'You have no active tasks. Enjoy the breathing room.'
        : 'There are no tasks in this view.';
    } else if (isEmpty) {
      elements.emptyTitle.textContent = 'A fresh start.';
      elements.emptyCopy.textContent = 'Add your first task above and make today count.';
    }
  }

  function addTask(text, priority, dueDate) {
    tasks.unshift({
      id: makeId(),
      text: text.trim(),
      priority,
      dueDate: dueDate || '',
      completed: false,
      createdAt: new Date().toISOString()
    });
    currentFilter = 'all';
    save();
    render();
  }

  function editTask(item, task) {
    const content = item.querySelector('.task-content');
    const input = document.createElement('input');
    input.className = 'edit-input';
    input.type = 'text';
    input.maxLength = 160;
    input.value = task.text;
    input.setAttribute('aria-label', 'Edit task text');
    content.replaceChildren(input);
    input.focus();
    input.select();

    let finished = false;
    const finish = shouldSave => {
      if (finished) return;
      finished = true;
      const nextText = input.value.trim();
      if (shouldSave && nextText) {
        task.text = nextText;
        save();
        showToast('Task updated');
      } else if (shouldSave && !nextText) {
        showToast('Task text cannot be empty');
      }
      render();
    };

    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); finish(true); }
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  elements.form.addEventListener('submit', event => {
    event.preventDefault();
    const text = elements.input.value.trim();
    if (!text) {
      elements.input.focus();
      return;
    }
    addTask(text, elements.priority.value, elements.dueDate.value);
    elements.form.reset();
    elements.input.focus();
    showToast('Task added');
  });

  // One delegated listener handles checkbox, edit, and delete actions for every task row.
  elements.list.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const item = button.closest('.task-item');
    const task = tasks.find(entry => entry.id === item?.dataset.id);
    if (!task) return;

    if (button.dataset.action === 'edit') editTask(item, task);
    if (button.dataset.action === 'delete') {
      tasks = tasks.filter(entry => entry.id !== task.id);
      save();
      render();
      showToast('Task deleted');
    }
  });

  elements.list.addEventListener('change', event => {
    if (event.target.matches('input[data-action="toggle"]')) {
      const item = event.target.closest('.task-item');
      const task = tasks.find(entry => entry.id === item?.dataset.id);
      if (!task) return;
      task.completed = event.target.checked;
      save();
      render();
    }
  });

  elements.filterTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      currentFilter = tab.dataset.filter;
      save();
      render();
    });
  });

  elements.clearCompleted.addEventListener('click', () => {
    const completed = tasks.filter(task => task.completed).length;
    if (!completed) return;
    tasks = tasks.filter(task => !task.completed);
    save();
    render();
    showToast(`${completed} completed ${completed === 1 ? 'task' : 'tasks'} cleared`);
  });

  render();
})();
