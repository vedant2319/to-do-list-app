class TodoApp {
    constructor() {
        this.todos = [];
        this.currentFilter = 'all';
        this.isAuthenticated = false;
        this.user = null;
        this.authToken = null;
        this.init();
    }

    async init() {
        await this.checkAuthentication();
        
        if (this.isAuthenticated) {
            this.bindEvents();
            await this.loadUser();
            await this.loadTodos();
            this.showApp();
        } else {
            this.showAuthRequired();
        }
    }

    async checkAuthentication() {
        try {
            const response = await fetch('/api/auth-status', {
                credentials: 'include',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                }
            });
            
            if (response.ok) {
                const data = await response.json();
                this.isAuthenticated = data.isAuthenticated;
                
                if (this.isAuthenticated) {
                    // Get auth token for subsequent requests
                    this.authToken = response.headers.get('Authorization');
                }
            } else {
                this.isAuthenticated = false;
            }
        } catch (error) {
            console.error('Error checking authentication:', error);
            this.isAuthenticated = false;
        }
    }

    async loadUser() {
        if (!this.isAuthenticated) return;

        try {
            const response = await this.makeAuthenticatedRequest('/api/user');
            if (response && response.ok) {
                this.user = await response.json();
                this.renderUserInfo();
            }
        } catch (error) {
            console.error('Error loading user:', error);
            this.showNotification('Failed to load user information', 'error');
        }
    }

    renderUserInfo() {
        if (!this.user) return;

        const userInfo = document.getElementById('user-info');
        const displayName = [this.user.firstName, this.user.lastName].filter(Boolean).join(' ') || 'User';
        
        userInfo.innerHTML = `
            <div class="user-details">
                ${this.user.imageUrl ? `<img src="${this.user.imageUrl}" alt="Profile" class="user-avatar">` : ''}
                <div>
                    <div class="user-name">${this.escapeHtml(displayName)}</div>
                    <div class="user-email">${this.escapeHtml(this.user.emailAddress || '')}</div>
                </div>
            </div>
        `;
    }

    showApp() {
        document.getElementById('loading-screen').style.display = 'none';
        document.getElementById('auth-required').style.display = 'none';
        document.getElementById('main-app').style.display = 'block';
    }

    showAuthRequired() {
        document.getElementById('loading-screen').style.display = 'none';
        document.getElementById('main-app').style.display = 'none';
        document.getElementById('auth-required').style.display = 'flex';
    }

    bindEvents() {
        // Sign out functionality
        document.getElementById('sign-out-btn').addEventListener('click', async () => {
            try {
                // Clear local state
                this.isAuthenticated = false;
                this.user = null;
                this.todos = [];
                
                // Redirect to sign-in page
                window.location.href = '/sign-in';
            } catch (error) {
                console.error('Error signing out:', error);
                // Force redirect anyway
                window.location.href = '/sign-in';
            }
        });

        // Form submission
        document.getElementById('todoForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.addTodo();
        });

        // Edit form submission
        document.getElementById('editForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.updateTodo();
        });

        // Filter tabs
        document.querySelectorAll('.filter-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                this.setFilter(e.target.dataset.filter);
            });
        });

        // Modal close
        document.querySelector('.modal-close').addEventListener('click', () => {
            this.closeModal();
        });

        // Close modal when clicking outside
        window.addEventListener('click', (e) => {
            const modal = document.getElementById('editModal');
            if (e.target === modal) {
                this.closeModal();
            }
        });
    }

    async makeAuthenticatedRequest(url, options = {}) {
        try {
            const requestOptions = {
                ...options,
                credentials: 'include',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    ...options.headers
                }
            };

            const response = await fetch(url, requestOptions);

            if (response.status === 401 || response.status === 403) {
                // User is not authenticated, redirect to sign-in
                this.isAuthenticated = false;
                this.showAuthRequired();
                return null;
            }

            if (!response.ok && response.status >= 500) {
                throw new Error(`Server error: ${response.status}`);
            }

            return response;
        } catch (error) {
            console.error('Request failed:', error);
            if (error.message.includes('Failed to fetch')) {
                this.showNotification('Network error. Please check your connection.', 'error');
            }
            throw error;
        }
    }

    async loadTodos() {
        try {
            const response = await this.makeAuthenticatedRequest('/api/todos');
            if (response && response.ok) {
                this.todos = await response.json();
                this.updateStats();
                this.renderTodos();
            } else if (response && !response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(errorData.error || 'Failed to load todos');
            }
        } catch (error) {
            console.error('Error loading todos:', error);
            this.showNotification('Failed to load todos: ' + error.message, 'error');
        }
    }

    updateStats() {
        const total = this.todos.length;
        const completed = this.todos.filter(t => t.completed).length;
        const pending = total - completed;
        
        const highPriority = this.todos.filter(t => t.priority === 'high').length;
        const mediumPriority = this.todos.filter(t => t.priority === 'medium').length;
        const lowPriority = this.todos.filter(t => t.priority === 'low').length;

        // Update DOM elements with error handling
        this.updateElementText('total-count', total);
        this.updateElementText('pending-count', pending);
        this.updateElementText('completed-count', completed);
        this.updateElementText('high-count', highPriority);
        this.updateElementText('medium-count', mediumPriority);
        this.updateElementText('low-count', lowPriority);
    }

    updateElementText(id, value) {
        const element = document.getElementById(id);
        if (element) {
            element.textContent = value;
        }
    }

    async addTodo() {
        const titleInput = document.getElementById('title');
        const descriptionInput = document.getElementById('description');
        const priorityInput = document.getElementById('priority');

        if (!titleInput || !priorityInput) {
            this.showNotification('Form elements not found', 'error');
            return;
        }

        const title = titleInput.value.trim();
        const description = descriptionInput ? descriptionInput.value.trim() : '';
        const priority = priorityInput.value;

        if (!title) {
            this.showNotification('Please enter a task title', 'error');
            return;
        }

        try {
            const response = await this.makeAuthenticatedRequest('/api/todos', {
                method: 'POST',
                body: JSON.stringify({ title, description, priority }),
            });

            if (response && response.ok) {
                const newTodo = await response.json();
                this.todos.unshift(newTodo);
                this.updateStats();
                this.renderTodos();
                this.clearForm();
                this.showNotification('Task added successfully!', 'success');
            } else if (response && !response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(errorData.error || 'Failed to add task');
            }
        } catch (error) {
            console.error('Error adding todo:', error);
            this.showNotification('Failed to add task: ' + error.message, 'error');
        }
    }

    async updateTodo() {
        const id = document.getElementById('editId').value;
        const title = document.getElementById('editTitle').value.trim();
        const description = document.getElementById('editDescription').value.trim();
        const priority = document.getElementById('editPriority').value;
        const completed = document.getElementById('editCompleted').checked;

        if (!title) {
            this.showNotification('Please enter a task title', 'error');
            return;
        }

        try {
            const response = await this.makeAuthenticatedRequest(`/api/todos/${id}`, {
                method: 'PUT',
                body: JSON.stringify({ title, description, priority, completed }),
            });

            if (response && response.ok) {
                const updatedTodo = await response.json();
                const index = this.todos.findIndex(todo => todo._id === id);
                if (index !== -1) {
                    this.todos[index] = updatedTodo;
                    this.updateStats();
                    this.renderTodos();
                    this.closeModal();
                    this.showNotification('Task updated successfully!', 'success');
                }
            } else if (response && !response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(errorData.error || 'Failed to update task');
            }
        } catch (error) {
            console.error('Error updating todo:', error);
            this.showNotification('Failed to update task: ' + error.message, 'error');
        }
    }

    async deleteTodo(id) {
        if (!confirm('Are you sure you want to delete this task?')) return;

        try {
            const response = await this.makeAuthenticatedRequest(`/api/todos/${id}`, {
                method: 'DELETE',
            });

            if (response && response.ok) {
                this.todos = this.todos.filter(todo => todo._id !== id);
                this.updateStats();
                this.renderTodos();
                this.showNotification('Task deleted successfully!', 'success');
            } else if (response && !response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(errorData.error || 'Failed to delete task');
            }
        } catch (error) {
            console.error('Error deleting todo:', error);
            this.showNotification('Failed to delete task: ' + error.message, 'error');
        }
    }

    async toggleComplete(id) {
        const todo = this.todos.find(t => t._id === id);
        if (!todo) return;

        try {
            const response = await this.makeAuthenticatedRequest(`/api/todos/${id}`, {
                method: 'PUT',
                body: JSON.stringify({ 
                    title: todo.title,
                    description: todo.description,
                    priority: todo.priority,
                    completed: !todo.completed 
                }),
            });

            if (response && response.ok) {
                const updatedTodo = await response.json();
                const index = this.todos.findIndex(t => t._id === id);
                if (index !== -1) {
                    this.todos[index] = updatedTodo;
                    this.updateStats();
                    this.renderTodos();
                }
            } else if (response && !response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(errorData.error || 'Failed to update task');
            }
        } catch (error) {
            console.error('Error toggling todo:', error);
            this.showNotification('Failed to update task: ' + error.message, 'error');
        }
    }

    renderTodos() {
        const container = document.getElementById('todoContainer');
        if (!container) {
            console.error('Todo container not found');
            return;
        }

        const filteredTodos = this.getFilteredTodos();

        if (filteredTodos.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <h3>No tasks found</h3>
                    <p>Add a new task to get started!</p>
                </div>
            `;
            return;
        }

        container.innerHTML = filteredTodos.map(todo => this.createTodoHTML(todo)).join('');
        this.bindTodoEvents(container);
    }

    bindTodoEvents(container) {
        // Complete/Undo buttons
        container.querySelectorAll('.btn-success').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const id = e.target.getAttribute('data-id');
                if (id) {
                    this.toggleComplete(id);
                }
            });
        });

        // Edit buttons
        container.querySelectorAll('.btn-warning').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const id = e.target.getAttribute('data-id');
                if (id) {
                    this.editTodo(id);
                }
            });
        });

        // Delete buttons
        container.querySelectorAll('.btn-danger').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const id = e.target.getAttribute('data-id');
                if (id) {
                    this.deleteTodo(id);
                }
            });
        });
    }

    createTodoHTML(todo) {
        const createdDate = new Date(todo.createdAt).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
        
        return `
            <div class="task-item ${todo.completed ? 'completed' : ''} ${todo.priority}-priority">
                <div class="task-header">
                    <div class="task-title">${this.escapeHtml(todo.title)}</div>
                    <div class="task-meta">
                        <span class="priority-badge priority-${todo.priority}">${todo.priority}</span>
                        <span>${createdDate}</span>
                    </div>
                </div>
                ${todo.description ? `<div class="task-description">${this.escapeHtml(todo.description)}</div>` : ''}
                <div class="task-actions">
                    <button class="btn-success" data-id="${todo._id}">
                        ${todo.completed ? '↶ Undo' : '✓ Complete'}
                    </button>
                    <button class="btn-warning" data-id="${todo._id}">✏️ Edit</button>
                    <button class="btn-danger" data-id="${todo._id}">🗑️ Delete</button>
                </div>
            </div>
        `;
    }

    getFilteredTodos() {
        switch (this.currentFilter) {
            case 'completed':
                return this.todos.filter(todo => todo.completed);
            case 'pending':
                return this.todos.filter(todo => !todo.completed);
            default:
                return this.todos;
        }
    }

    setFilter(filter) {
        this.currentFilter = filter;
        
        // Update filter button states
        document.querySelectorAll('.filter-tab').forEach(tab => {
            tab.classList.remove('active');
        });
        
        const activeTab = document.querySelector(`[data-filter="${filter}"]`);
        if (activeTab) {
            activeTab.classList.add('active');
        }
        
        this.renderTodos();
    }

    editTodo(id) {
        const todo = this.todos.find(t => t._id === id);
        if (!todo) {
            this.showNotification('Task not found', 'error');
            return;
        }

        // Populate edit form
        document.getElementById('editId').value = todo._id;
        document.getElementById('editTitle').value = todo.title;
        document.getElementById('editDescription').value = todo.description || '';
        document.getElementById('editPriority').value = todo.priority;
        document.getElementById('editCompleted').checked = todo.completed;

        // Show modal
        document.getElementById('editModal').style.display = 'block';
    }

    closeModal() {
        const modal = document.getElementById('editModal');
        if (modal) {
            modal.style.display = 'none';
        }
    }

    clearForm() {
        const form = document.getElementById('todoForm');
        if (form) {
            form.reset();
        }
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    showNotification(message, type) {
        console.log(`${type.toUpperCase()}: ${message}`);
        
        // Create toast notification
        const toast = document.createElement('div');
        toast.textContent = message;
        toast.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 20px;
            border-radius: 8px;
            color: white;
            font-weight: 500;
            z-index: 10000;
            max-width: 300px;
            word-wrap: break-word;
            transition: all 0.3s ease;
            ${type === 'success' ? 'background: #059669;' : 'background: #dc2626;'}
        `;
        
        document.body.appendChild(toast);
        
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(100%)';
            setTimeout(() => {
                if (document.body.contains(toast)) {
                    document.body.removeChild(toast);
                }
            }, 300);
        }, 3000);
    }
}

// Global functions
function closeModal() {
    if (window.todoApp) {
        window.todoApp.closeModal();
    }
}

// Initialize app when DOM is ready
let todoApp;
document.addEventListener('DOMContentLoaded', () => {
    console.log('Initializing Todo App...');
    todoApp = new TodoApp();
    window.todoApp = todoApp; // Make it globally accessible
});

// Handle page visibility changes
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && todoApp && todoApp.isAuthenticated) {
        // Refresh data when page becomes visible
        todoApp.checkAuthentication();
    }
});
