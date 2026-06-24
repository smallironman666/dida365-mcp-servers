import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
    CallToolRequestSchema,
    ErrorCode,
    ListResourcesRequestSchema,
    ListToolsRequestSchema,
    McpError,
    ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import axios, { AxiosResponse } from "axios";
import dotenv from "dotenv";

// 加载环境变量
dotenv.config();

// 滴答清单API基础配置
const DIDA365_BASE_URL = "https://api.dida365.com/open/v1";
const DIDA365_TOKEN = process.env.DIDA365_TOKEN;

if (!DIDA365_TOKEN) {
    console.error("Error: DIDA365_TOKEN not found in environment variables");
    process.exit(1);
}

// 创建axios实例
const dida365Api = axios.create({
    baseURL: DIDA365_BASE_URL,
    headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${DIDA365_TOKEN}`,
    },
});

// 接口类型定义
interface ChecklistItem {
    id?: string;                     // Subtask identifier
    title?: string;                  // Subtask title
    status?: 0 | 1 |number;                  // Completion status: Normal: 0, Completed: 1
    completedTime?: string;          // Completed time in "yyyy-MM-dd'T'HH:mm:ssZ"
    isAllDay?: boolean;              // All day
    sortOrder?: number;              // Subtask sort order
    startDate?: string;              // Start date time in "yyyy-MM-dd'T'HH:mm:ssZ"
    timeZone?: string;               // Subtask timezone
}

interface Task {
    id?: string;                     // Task identifier
    projectId?: string;              // Task project id
    title?: string;                  // Task title
    isAllDay?: boolean;              // All day
    completedTime?: string;          // Task completed time in "yyyy-MM-dd'T'HH:mm:ssZ"
    content?: string;                // Task content
    desc?: string;                   // Task description of checklist
    dueDate?: string;                // Task due date time in "yyyy-MM-dd'T'HH:mm:ssZ"
    items?: ChecklistItem[];         // Subtasks of Task
    priority?: 0 | 1 | 3 | 5 | number;        // Task priority: None:0, Low:1, Medium:3, High:5
    reminders?: string[];            // List of reminder triggers
    repeatFlag?: string;             // Recurring rules of task
    sortOrder?: number;              // Task sort order
    startDate?: string;              // Start date time in "yyyy-MM-dd'T'HH:mm:ssZ"
    status?: -1 | 0 | 2 | number;             // Task status: Abandoned: -1, Normal: 0, Completed: 2
    timeZone?: string;               // Task timezone
    tags?: string[];                 // Tags applied to the task
    parentId?: string;               // Parent task id (for sub-tasks linked by parentId)
}

interface Project {
    id?: string;
    name?: string;
    color?: string;
    sortOrder?: number;
    viewMode? : string;
    kind? :string;
    closed?:boolean;
    groupId?: string;
    permission?:string;



}

interface TaskListResponse {
    tasks: Task[];
    total: number;
}

interface ProjectListResponse {
    projects: Project[];
}

// 创建服务器实例
const server = new Server(
    {
        name: "dida365-mcp-server",
        version: "1.0.0",
    },{
        capabilities: {
            tools: {},
            resources: {},
        },
    }
);

// 工具列表
// 工具列表
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: "create_task",
                description: "Create a new task in Dida365 with specified details including title, project ID, content, due date and priority. The task will be created under the specified project. Requires at least title and projectId. Returns the created task details.",
                inputSchema: {
                    type: "object",
                    properties: {
                        title: {
                            type: "string",
                            description: "The title/name of the task (required)",
                        },
                        projectId: {
                            type: "string",
                            description: "The ID of the project where this task belongs (required)",
                        },
                        content: {
                            type: "string",
                            description: "Detailed description/content of the task",
                        },
                        dueDate: {
                            type: "string",
                            description: "Due date in ISO 8601 format (e.g., 2023-12-31T23:59:59Z or 2026-06-30T15:59:59.000+0000)",
                        },
                        startDate: {
                            type: "string",
                            description: "Start date in ISO 8601 format (Dida365 typically sets startDate equal to dueDate when only one is given)",
                        },
                        priority: {
                            type: "number",
                            description: "Priority — valid values ONLY: 0 (none), 1 (low), 3 (medium), 5 (high). Other values are ignored by Dida365.",
                        },
                        tags: {
                            type: "array",
                            items: { type: "string" },
                            description: "Tags applied to the task, e.g. ['waiting', 'deep']. Stored as-is in Dida365.",
                        },
                        repeatFlag: {
                            type: "string",
                            description: "RFC 5545 RRULE for recurring tasks, e.g. 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=SU' = every Sunday.",
                        },
                        reminders: {
                            type: "array",
                            items: { type: "string" },
                            description: "RFC 5545 trigger expressions, e.g. ['TRIGGER:PT0M'] = remind at due time, ['TRIGGER:-PT15M'] = 15 min before.",
                        },
                        timeZone: {
                            type: "string",
                            description: "IANA time zone, e.g. 'Asia/Shanghai', 'America/New_York'. Required for accurate dueDate interpretation on the client.",
                        },
                        isAllDay: {
                            type: "boolean",
                            description: "Whether the task is an all-day event (true) or has a specific time (false).",
                        },
                    },
                    required: ["title", "projectId"],
                },
            },
            {
                name: "get_task_by_projectId_and_taskId",
                description: "Retrieve a specific task's details by providing both the project ID and task ID. Returns complete task information including title, content, status, due date, priority, and subtasks if any.",
                inputSchema: {
                    type: "object",
                    properties: {
                        projectId: {
                            type: "string",
                            description: "The ID of the project containing the task (required)"
                        },
                        taskId: {
                            type: "string",
                            description: "The ID of the task to retrieve (required)"
                        }
                    },
                    required: ["projectId","taskId"]
                }
            },
            {
                name: "get_tasks_by_projectId",
                description: "Get all tasks belonging to a specific project by project ID. Returns a list of tasks with their basic information. Useful for viewing all tasks in a project.",
                inputSchema: {
                    type: "object",
                    properties: {
                        projectId: {
                            type: "string",
                            description: "The ID of the project whose tasks you want to list (required)",
                        },
                    },
                    required: ["projectId"],
                },
            },
            {
                name: "update_task",
                description: "Modify an existing task's properties. Can update title, content, due date, priority or status. At least taskId is required. Returns the updated task details.",
                inputSchema: {
                    type: "object",
                    properties: {
                        taskId: {
                            type: "string",
                            description: "The ID of the task to update (required)",
                        },
                        title: {
                            type: "string",
                            description: "New title for the task",
                        },
                        content: {
                            type: "string",
                            description: "New content/description for the task",
                        },
                        dueDate: {
                            type: "string",
                            description: "New due date in ISO 8601 format",
                        },
                        startDate: {
                            type: "string",
                            description: "Start date in ISO 8601 format",
                        },
                        priority: {
                            type: "number",
                            description: "Priority — valid values ONLY: 0 (none), 1 (low), 3 (medium), 5 (high). Other values are ignored by Dida365.",
                        },
                        status: {
                            type: "number",
                            description: "Task status: -1 (abandoned), 0 (incomplete/normal), 2 (completed). NOTE: Dida365 OpenAPI does not document status=-1 but accepts it for marking a task as abandoned; status=1 is NOT valid (the completed value is 2).",
                        },
                        tags: {
                            type: "array",
                            items: { type: "string" },
                            description: "Replace the task's tag list. Pass the full desired array (existing tags are NOT auto-merged).",
                        },
                        repeatFlag: {
                            type: "string",
                            description: "RFC 5545 RRULE for recurring tasks, e.g. 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=SU'. Pass empty string to clear.",
                        },
                        reminders: {
                            type: "array",
                            items: { type: "string" },
                            description: "RFC 5545 trigger expressions, e.g. ['TRIGGER:PT0M']. Replaces existing reminders.",
                        },
                        timeZone: {
                            type: "string",
                            description: "IANA time zone, e.g. 'Asia/Shanghai'.",
                        },
                        isAllDay: {
                            type: "boolean",
                            description: "Whether the task is an all-day event.",
                        },
                    },
                    required: ["taskId"],
                },
            },
            {
                name: "delete_task",
                description: "Permanently delete a task from a project. Requires both task ID and project ID for confirmation. Returns success message upon deletion.",
                inputSchema: {
                    type: "object",
                    properties: {
                        taskId: {
                            type: "string",
                            description: "The ID of the task to delete (required)",
                        },
                        projectId: {
                            type: "string",
                            description: "The ID of the project containing the task (required)"
                        }
                    },
                    required: ["taskId","projectId"],
                },
            },
            {
                name: "complete_task",
                description: "Mark a task as completed. Requires both task ID and project ID. Updates the task's status to completed and sets completion timestamp.",
                inputSchema: {
                    type: "object",
                    properties: {
                        taskId: {
                            type: "string",
                            description: "The ID of the task to mark as complete (required)",
                        },
                        projectId: {
                            type: "string",
                            description: "The ID of the project containing the task (required)"
                        }
                    },
                    required: ["taskId","projectId"],
                },
            },
            {
                name: "get_projects",
                description: "Retrieve a list of all projects in the Dida365 account. Returns project details including ID, name, color, view mode and sort order. No parameters required.",
                inputSchema: {
                    type: "object",
                    properties: {},
                },
                required: [],
            },
            {
                name: "get_project_by_projectId",
                description: "Get detailed information about a specific project by its ID. Returns project metadata including name, color, view mode, kind and sort order.",
                inputSchema: {
                    type: "object",
                    properties: {
                        projectId: {
                            type: "string",
                            description: "The ID of the project to retrieve (required)"
                        }
                    },
                    required: ["projectId"]
                }
            },
            {
                name: "create_project",
                description: "Create a new project in Dida365. Requires at least a project name. Can specify color, view mode, kind and sort order. Returns the created project details.",
                inputSchema: {
                    type: "object",
                    properties: {
                        name: {
                            type: "string",
                            description: "Name of the new project (required)",
                        },
                        color: {
                            type: "string",
                            description: 'Hex color code for the project (e.g., "#F18181")',
                        },
                        sortOrder:{
                            type:"integer",
                            description:"Numerical sort order value (default 0)"
                        },
                        viewMode:{
                            type:"string",
                            description:'View mode: "list", "kanban", or "timeline"'
                        },
                        kind:{
                            type:"string",
                            description:'Project type: "TASK" or "NOTE"'
                        }
                    },
                    required: ["name"],
                },
            },
            {
                name: "update_project_by_projectID",
                description: "Update an existing project's properties. Requires project ID. Can modify name, color, view mode, kind and sort order. Returns updated project details.",
                inputSchema: {
                    type: "object",
                    properties: {
                        projectId:{
                            type: "string",
                            description: "The ID of the project to update (required)"
                        },
                        name: {
                            type: "string",
                            description: "New name for the project"
                        },
                        color: {
                            type: "string",
                            description: "New hex color code for the project",
                        },
                        sortOrder:{
                            type:"integer",
                            description:"Updated sort order value"
                        },
                        viewMode:{
                            type:"string",
                            description:'Updated view mode: "list", "kanban", or "timeline"'
                        },
                        kind:{
                            type:"string",
                            description:'Updated project kind: "TASK" or "NOTE"'
                        }
                    },
                    required: ["projectId"],
                },
            },
            {
                name: "delete_project_by_projectID",
                description: "Permanently delete a project by its ID. This will also delete all tasks within the project. Returns success message upon deletion.",
                inputSchema: {
                    type: "object",
                    properties: {
                        projectId:{
                            type: "string",
                            description: "The ID of the project to delete (required)"
                        }
                    },
                    required: ["projectId"],
                },
            },
            // ============ 以下 13 个工具为补齐 jacepark12 ticktick-mcp Python 版能力 ============
            {
                name: "get_task",
                description: "Retrieve a specific task by project ID and task ID. Alias of get_task_by_projectId_and_taskId, kept for compatibility with the Python ticktick-mcp tool naming. Requires both IDs because Dida365 OpenAPI does not support task lookup by taskId alone.",
                inputSchema: {
                    type: "object",
                    properties: {
                        projectId: { type: "string", description: "The ID of the project containing the task (required)" },
                        taskId: { type: "string", description: "The ID of the task to retrieve (required)" },
                    },
                    required: ["projectId", "taskId"],
                },
            },
            {
                name: "create_subtask",
                description: "Create a sub-task under a parent task. Uses the same POST /task endpoint as create_task but adds parentId. Note: Dida365 'subtask' here means a child task linked by parentId — not a checklist item inside task.items.",
                inputSchema: {
                    type: "object",
                    properties: {
                        title: { type: "string", description: "Sub-task title (required)" },
                        projectId: { type: "string", description: "ID of the project the parent task belongs to (required)" },
                        parentId: { type: "string", description: "ID of the parent task (required)" },
                        content: { type: "string", description: "Sub-task content/description" },
                        dueDate: { type: "string", description: "Due date in ISO 8601 format" },
                        priority: { type: "number", description: "Priority: 0(none), 1(low), 3(medium), 5(high)" },
                    },
                    required: ["title", "projectId", "parentId"],
                },
            },
            {
                name: "get_all_tasks",
                description: "Retrieve all uncompleted tasks across all open projects. Implementation: GET /project to list projects, then GET /project/{id}/data per project (N+1 calls, sequential). Filters out projects where closed=true.",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "search_tasks",
                description: "Search uncompleted tasks across all open projects by case-insensitive substring match on task title, content, and checklist item titles (task.items[*].title). Implementation is client-side filter over get_all_tasks results.",
                inputSchema: {
                    type: "object",
                    properties: {
                        searchTerm: { type: "string", description: "Substring to search (case-insensitive, required)" },
                    },
                    required: ["searchTerm"],
                },
            },
            {
                name: "get_overdue_tasks",
                description: "Retrieve uncompleted tasks whose dueDate is strictly earlier than the current UTC timestamp. NOTE: this uses full-timestamp comparison, so a task due 23:59 today is NOT overdue until that moment passes (matches Python ticktick-mcp behavior for prompt compatibility).",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "get_tasks_due_today",
                description: "Retrieve uncompleted tasks whose dueDate falls on today (UTC date-only comparison). Tasks already completed or without dueDate are excluded.",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "get_tasks_due_tomorrow",
                description: "Retrieve uncompleted tasks whose dueDate falls on tomorrow (UTC date-only comparison).",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "get_tasks_due_in_days",
                description: "Retrieve uncompleted tasks due exactly N days from today (UTC date-only, exact-day match, not <= range). days=0 means today, days=1 means tomorrow, etc.",
                inputSchema: {
                    type: "object",
                    properties: {
                        days: { type: "number", description: "Number of days from today, must be >= 0 (required)" },
                    },
                    required: ["days"],
                },
            },
            {
                name: "get_tasks_due_this_week",
                description: "Retrieve uncompleted tasks whose dueDate falls within the next 7 days inclusive (today through today+7). Overdue tasks are excluded.",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "get_tasks_by_priority",
                description: "Retrieve uncompleted tasks matching a specific priority value. Valid priorityId values are 0(none), 1(low), 3(medium), 5(high). Other values return an error.",
                inputSchema: {
                    type: "object",
                    properties: {
                        priorityId: { type: "number", description: "Priority filter: 0/1/3/5 (required)" },
                    },
                    required: ["priorityId"],
                },
            },
            {
                name: "get_engaged_tasks",
                description: "GTD 'engaged' tasks — what to focus on right now. Returns uncompleted tasks matching: priority==5 (high) OR overdue OR due today. NOTE: 'engaged' is an MCP-invented label, not a Dida365 field.",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "get_next_tasks",
                description: "GTD 'next' tasks — what to do soon. Returns uncompleted tasks matching: priority==3 (medium) OR due tomorrow. NOTE: 'next' is an MCP-invented label, not a Dida365 field.",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "batch_create_tasks",
                description: "Create multiple tasks in one MCP call. Implementation is sequential POST /task per item (Dida365 has no real batch endpoint and parallel POST may trigger rate-limit). Each task is validated independently (title + projectId required, priority must be 0/1/3/5, dueDate must be parseable). Returns {created: [...], failed: [{index, error}]} summary.",
                inputSchema: {
                    type: "object",
                    properties: {
                        tasks: {
                            type: "array",
                            description: "Array of task definitions to create",
                            items: {
                                type: "object",
                                properties: {
                                    title: { type: "string" },
                                    projectId: { type: "string" },
                                    content: { type: "string" },
                                    dueDate: { type: "string" },
                                    priority: { type: "number" },
                                },
                                required: ["title", "projectId"],
                            },
                        },
                    },
                    required: ["tasks"],
                },
            },
        ],
    };
});
// 工具调用处理器
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    if (!args) {
        throw new McpError(ErrorCode.InvalidRequest, "参数不能为空");
    }

    try {
        switch (name) {
            case "create_task": {
                const task: Task = {
                    title: args.title as string,
                    projectId: args.projectId as string,
                };

                if (args.content) task.content = args.content as string;
                if (args.dueDate) task.dueDate = args.dueDate as string;
                if (args.startDate) task.startDate = args.startDate as string;
                if (args.priority !== undefined) task.priority = args.priority as number;
                if (args.tags) task.tags = args.tags as string[];
                if (args.repeatFlag) task.repeatFlag = args.repeatFlag as string;
                if (args.reminders) task.reminders = args.reminders as string[];
                if (args.timeZone) task.timeZone = args.timeZone as string;
                if (args.isAllDay !== undefined) task.isAllDay = args.isAllDay as boolean;

                const response: AxiosResponse = await dida365Api.post("/task", task);

                return {
                    content: [
                        {
                            type: "text",
                            text: `任务创建成功: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            case "get_task_by_projectId_and_taskId":{
                const params: Record<string, any> = {};
                if(!args.projectId||!args.taskId) throw new McpError(ErrorCode.InvalidRequest, "项目ID或任务ID为空")
                if (args.projectId) params.projectId = args.projectId;
                if (args.taskId) params.taskId = args.taskId;
                const response = await dida365Api.get(`/project/${params.projectId}/task/${params.taskId}`);

                return {
                    content: [
                        {
                            type: "text",
                            text: `任务: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            case "get_tasks_by_projectId": {
                const params: Record<string, any> = {};
                if (args.projectId) params.projectId = args.projectId;
                else throw new McpError(ErrorCode.InvalidRequest, "项目名称为空");
                const response = await dida365Api.get(`/project/${params.projectId}/data`);

                return {
                    content: [
                        {
                            type: "text",
                            text: `任务列表: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }

            case "update_task": {
                const taskId = args.taskId as string;
                const updateData: Partial<Task> & { id: string } = { id: taskId };

                if (args.title) updateData.title = args.title as string;
                if (args.content) updateData.content = args.content as string;
                if (args.dueDate) updateData.dueDate = args.dueDate as string;
                if (args.startDate) updateData.startDate = args.startDate as string;
                if (args.priority !== undefined) updateData.priority = args.priority as number;
                if (args.status !== undefined) updateData.status = args.status as number;
                if (args.tags) updateData.tags = args.tags as string[];
                if (args.repeatFlag !== undefined) updateData.repeatFlag = args.repeatFlag as string;
                if (args.reminders) updateData.reminders = args.reminders as string[];
                if (args.timeZone) updateData.timeZone = args.timeZone as string;
                if (args.isAllDay !== undefined) updateData.isAllDay = args.isAllDay as boolean;

                const response: AxiosResponse = await dida365Api.post(`/task/${taskId}`, updateData);

                return {
                    content: [
                        {
                            type: "text",
                            text: `任务更新成功: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }

            case "delete_task": {
                const taskId = args.taskId as string;
                const projectId = args.projectId as string;
                throwValidError(projectId,taskId);
                await dida365Api.delete(`/project/${projectId}/task/${taskId}`);

                return {
                    content: [
                        {
                            type: "text",
                            text: `任务 ${taskId} 删除成功`,
                        },
                    ],
                };
            }

            case "get_projects": {
                const response: AxiosResponse<ProjectListResponse> = await dida365Api.get("/project");

                return {
                    content: [
                        {
                            type: "text",
                            text: `项目列表: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }

            case "create_project": {
                const project: Project = {
                    name: args.name as string,
                    ...(args.color ? {color: args.color as string} : {}),
                    ...(args.sortOrder ? {sortOrder: args.sortOrder as number} : 0),
                    ...(args.viewMode ? {viewMode: args.viewMode as string} : {}),
                    ...(args.kind ? {kind: args.kind as string} : {}),
                };

                const response: AxiosResponse = await dida365Api.post("/project", project);

                return {
                    content: [
                        {
                            type: "text",
                            text: `项目创建成功: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            case "update_project_by_projectID":{
                const project: Project = {
                    id : args.projectId as string,
                    name: args.name as string,
                    ...(args.color ? { color: args.color as string } : {}),
                    ...(args.sortOrder ? {sortOrder: args.sortOrder as number}:0),
                    ...(args.viewMode ? {viewMode: args.viewMode as string}:{}),
                    ...(args.kind ? {kind:args.kind as string}:{})
                };
                throwValidError(args.projectId as string,"1");
                const response: AxiosResponse = await dida365Api.post("/project", project);

                return {
                    content: [
                        {
                            type: "text",
                            text: `项目创建成功: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            case "delete_project_by_projectID":{
                const projectId:string = args.projectId as string;
                throwValidError(projectId,"1");

                const response: AxiosResponse = await dida365Api.delete(`/project/${projectId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `删除项目成功: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            case "complete_task":{
                const taskId = args.taskId as string;
                const projectId = args.projectId as string;
                throwValidError(projectId,taskId);

                const response: AxiosResponse = await  dida365Api.post(`/project/${projectId}/task/${taskId}/complete`)

                return {
                    content:[
                        {
                            type:"text",
                            text: `任务更新: ${JSON.stringify(response.data, null, 2)}`
                        }
                    ]
                }
            }
            case "get_project_by_projectId":{
                const projectId = args.projectId as string;
                throwValidError(projectId,"1");
                const response: AxiosResponse = await  dida365Api.get(`project/${projectId}`);
                return {
                    content:[
                        {
                            type:"text",
                            text: `获取project成功: ${JSON.stringify(response.data, null, 2)}`
                        }
                    ]
                }
            }

            // ============ 以下 13 个 case 为补齐 jacepark12 ticktick-mcp Python 版能力 ============
            case "get_task": {
                const projectId = args.projectId as string;
                const taskId = args.taskId as string;
                throwValidError(projectId, taskId);
                const response: AxiosResponse = await dida365Api.get(`/project/${projectId}/task/${taskId}`);
                return {
                    content: [{ type: "text", text: `任务: ${JSON.stringify(response.data, null, 2)}` }],
                };
            }
            case "create_subtask": {
                const title = args.title as string;
                const projectId = args.projectId as string;
                const parentId = args.parentId as string;
                if (!title) throw new McpError(ErrorCode.InvalidRequest, "title 为空");
                throwValidError(projectId, parentId);
                const body: Task & { parentId?: string } = { title, projectId, parentId };
                if (args.content) body.content = args.content as string;
                if (args.dueDate) body.dueDate = args.dueDate as string;
                if (args.priority !== undefined) body.priority = args.priority as number;
                const response: AxiosResponse = await dida365Api.post("/task", body);
                return {
                    content: [{ type: "text", text: `子任务创建成功: ${JSON.stringify(response.data, null, 2)}` }],
                };
            }
            case "get_all_tasks": {
                const tasks = await getAllProjectsWithTasks();
                return {
                    content: [{ type: "text", text: `全部任务 (${tasks.length} 条): ${JSON.stringify(tasks, null, 2)}` }],
                };
            }
            case "search_tasks": {
                const searchTerm = args.searchTerm as string;
                if (!searchTerm) throw new McpError(ErrorCode.InvalidRequest, "searchTerm 为空");
                const tasks = await getAllProjectsWithTasks();
                const matched = tasks.filter((t) => taskMatchesSearch(t, searchTerm));
                return {
                    content: [{ type: "text", text: `搜索 "${searchTerm}" 命中 (${matched.length} 条): ${JSON.stringify(matched, null, 2)}` }],
                };
            }
            case "get_overdue_tasks": {
                const tasks = await getAllProjectsWithTasks();
                const overdue = tasks.filter(isTaskOverdue);
                return {
                    content: [{ type: "text", text: `已过期任务 (${overdue.length} 条): ${JSON.stringify(overdue, null, 2)}` }],
                };
            }
            case "get_tasks_due_today": {
                const tasks = await getAllProjectsWithTasks();
                const due = tasks.filter(isTaskDueToday);
                return {
                    content: [{ type: "text", text: `今日到期任务 (${due.length} 条): ${JSON.stringify(due, null, 2)}` }],
                };
            }
            case "get_tasks_due_tomorrow": {
                const tasks = await getAllProjectsWithTasks();
                const due = tasks.filter((t) => isTaskDueInDays(t, 1));
                return {
                    content: [{ type: "text", text: `明日到期任务 (${due.length} 条): ${JSON.stringify(due, null, 2)}` }],
                };
            }
            case "get_tasks_due_in_days": {
                const days = args.days as number;
                if (typeof days !== "number" || days < 0) {
                    throw new McpError(ErrorCode.InvalidRequest, "days 必须是 >= 0 的数字");
                }
                const tasks = await getAllProjectsWithTasks();
                const due = tasks.filter((t) => isTaskDueInDays(t, days));
                return {
                    content: [{ type: "text", text: `${days} 天后到期任务 (${due.length} 条): ${JSON.stringify(due, null, 2)}` }],
                };
            }
            case "get_tasks_due_this_week": {
                const tasks = await getAllProjectsWithTasks();
                const today = startOfUtcDay(new Date());
                const weekFromToday = new Date(today.getTime() + 7 * 86400_000);
                const due = tasks.filter((t) => {
                    if (!t.dueDate || t.status === 2) return false;
                    const d = parseDidaDate(t.dueDate);
                    if (!d) return false;
                    const dayOnly = startOfUtcDay(d);
                    return dayOnly.getTime() >= today.getTime() && dayOnly.getTime() <= weekFromToday.getTime();
                });
                return {
                    content: [{ type: "text", text: `本周到期任务 (${due.length} 条): ${JSON.stringify(due, null, 2)}` }],
                };
            }
            case "get_tasks_by_priority": {
                const priorityId = args.priorityId as number;
                if (!PRIORITY_VALUES.has(priorityId)) {
                    throw new McpError(ErrorCode.InvalidRequest, `priorityId 必须是 0/1/3/5 之一, 收到: ${priorityId}`);
                }
                const tasks = await getAllProjectsWithTasks();
                const filtered = tasks.filter((t) => (t.priority ?? 0) === priorityId);
                return {
                    content: [{ type: "text", text: `优先级 ${priorityId} 任务 (${filtered.length} 条): ${JSON.stringify(filtered, null, 2)}` }],
                };
            }
            case "get_engaged_tasks": {
                const tasks = await getAllProjectsWithTasks();
                const engaged = tasks.filter((t) => (t.priority ?? 0) === 5 || isTaskOverdue(t) || isTaskDueToday(t));
                return {
                    content: [{ type: "text", text: `engaged 任务 (${engaged.length} 条): ${JSON.stringify(engaged, null, 2)}` }],
                };
            }
            case "get_next_tasks": {
                const tasks = await getAllProjectsWithTasks();
                const next = tasks.filter((t) => (t.priority ?? 0) === 3 || isTaskDueInDays(t, 1));
                return {
                    content: [{ type: "text", text: `next 任务 (${next.length} 条): ${JSON.stringify(next, null, 2)}` }],
                };
            }
            case "batch_create_tasks": {
                const rawTasks = args.tasks as Array<Record<string, any>>;
                if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
                    throw new McpError(ErrorCode.InvalidRequest, "tasks 必须是非空数组");
                }
                const created: any[] = [];
                const failed: Array<{ index: number; error: string }> = [];
                for (let i = 0; i < rawTasks.length; i++) {
                    const t = rawTasks[i];
                    const validationError = validateTaskInput(t);
                    if (validationError) {
                        failed.push({ index: i, error: validationError });
                        continue;
                    }
                    try {
                        const body: Task = { title: t.title, projectId: t.projectId };
                        if (t.content) body.content = t.content;
                        if (t.dueDate) body.dueDate = t.dueDate;
                        if (t.priority !== undefined) body.priority = t.priority;
                        const resp: AxiosResponse = await dida365Api.post("/task", body);
                        created.push(resp.data);
                    } catch (e) {
                        const msg = axios.isAxiosError(e)
                            ? `API 失败 (${e.response?.status}): ${e.response?.data?.message || e.message}`
                            : (e instanceof Error ? e.message : String(e));
                        failed.push({ index: i, error: msg });
                    }
                }
                return {
                    content: [{ type: "text", text: `批量创建完成: 成功 ${created.length} 失败 ${failed.length}\n${JSON.stringify({ created, failed }, null, 2)}` }],
                };
            }
            default:
                throw new McpError(
                    ErrorCode.MethodNotFound,
                    `未知工具: ${name}`
                );
        }
    } catch (error) {
        if (axios.isAxiosError(error)) {
            const status = error.response?.status;
            const message = error.response?.data?.message || error.message;
            throw new McpError(
                ErrorCode.InternalError,
                `滴答清单API调用失败 (${status}): ${message}`
            );
        }
        throw new McpError(
            ErrorCode.InternalError,
            `工具执行失败: ${error instanceof Error ? error.message : String(error)}`
        );
    }
});

// 资源列表处理器
server.setRequestHandler(ListResourcesRequestSchema, async () => {
    return {
        resources: [
            {
                uri: "dida365://tasks",
                mimeType: "application/json",
                name: "滴答清单任务",
                description: "获取所有任务的概览",
            },
            {
                uri: "dida365://projects",
                mimeType: "application/json",
                name: "滴答清单项目",
                description: "获取所有项目的概览",
            },
        ],
    };
});

// 资源读取处理器
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const uri = request.params.uri;

    try {
        switch (uri) {
            case "dida365://tasks": {
                const response: AxiosResponse<TaskListResponse> = await dida365Api.get("/task");
                return {
                    contents: [
                        {
                            uri,
                            mimeType: "application/json",
                            text: JSON.stringify(response.data, null, 2),
                        },
                    ],
                };
            }

            case "dida365://projects": {
                const response: AxiosResponse<ProjectListResponse> = await dida365Api.get("/project");
                return {
                    contents: [
                        {
                            uri,
                            mimeType: "application/json",
                            text: JSON.stringify(response.data, null, 2),
                        },
                    ],
                };
            }

            default:
                throw new McpError(
                    ErrorCode.InvalidRequest,
                    `未知资源URI: ${uri}`
                );
        }
    } catch (error) {
        if (axios.isAxiosError(error)) {
            const status = error.response?.status;
            const message = error.response?.data?.message || error.message;
            throw new McpError(
                ErrorCode.InternalError,
                `滴答清单API调用失败 (${status}): ${message}`
            );
        }
        throw new McpError(
            ErrorCode.InternalError,
            `资源获取失败: ${error instanceof Error ? error.message : String(error)}`
        );
    }
});
function throwValidError(projectId : string,taskId : string){
    if(!projectId&&!taskId) throw new McpError(ErrorCode.InvalidRequest,"projectId 和 taskId 为空")
    if(!projectId) throw new McpError(ErrorCode.InvalidRequest,"projectId 为空")
    if(!taskId) throw new McpError(ErrorCode.InvalidRequest,"taskId 为空")
}

// ============ 13 个新工具共享 helper ============

// 合法 priority 值（Dida365 不支持其他值）
const PRIORITY_VALUES = new Set<number>([0, 1, 3, 5]);

// 解析 Dida365 的 dueDate 字符串。OpenAPI 返回格式为 "yyyy-MM-dd'T'HH:mm:ss.SSSZ"
// （如 "2025-06-24T14:30:00.000+0000"），JS Date 原生不解析 "+0000" 形式的时区
// （需要 "+00:00" 或 "Z"），所以做一次 regex 兼容。
function parseDidaDate(s: string): Date | null {
    if (!s) return null;
    // +0000 -> +00:00，-0800 -> -08:00
    const normalized = s.replace(/([+-])(\d{2})(\d{2})$/, "$1$2:$3");
    const d = new Date(normalized);
    return isNaN(d.getTime()) ? null : d;
}

// 取一个 Date 的 UTC 0 点（用于日期级别比较）
function startOfUtcDay(d: Date): Date {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// 已过期：dueDate < now（全时间戳比较），且 status != 已完成
// NOTE: 保留 Python 版的全时间戳比较行为（vs date-only 不一致是已知差异）
function isTaskOverdue(t: Task): boolean {
    if (!t.dueDate || t.status === 2) return false;
    const d = parseDidaDate(t.dueDate);
    if (!d) return false;
    return d.getTime() < Date.now();
}

// 今日到期：dueDate 的 UTC 日期 == 今日 UTC 日期
// NOTE: 跨时区用户（如 +0800 用户的 "今天 23:00"）在 UTC 已是次日，这是 Python 版的已知 silent bug
function isTaskDueToday(t: Task): boolean {
    if (!t.dueDate || t.status === 2) return false;
    const d = parseDidaDate(t.dueDate);
    if (!d) return false;
    return startOfUtcDay(d).getTime() === startOfUtcDay(new Date()).getTime();
}

// N 天后到期：精确日期匹配（不是 <= N 天的范围）
function isTaskDueInDays(t: Task, days: number): boolean {
    if (!t.dueDate || t.status === 2) return false;
    const d = parseDidaDate(t.dueDate);
    if (!d) return false;
    const target = new Date(startOfUtcDay(new Date()).getTime() + days * 86400_000);
    return startOfUtcDay(d).getTime() === target.getTime();
}

// 子串匹配 task.title / task.content / task.items[*].title（不区分大小写）
// NOTE: items 是 checklist 子项，不是 parentId 关联的子任务，跟 Python 行为一致
function taskMatchesSearch(t: Task, term: string): boolean {
    const lower = term.toLowerCase();
    if ((t.title || "").toLowerCase().includes(lower)) return true;
    if ((t.content || "").toLowerCase().includes(lower)) return true;
    for (const item of t.items || []) {
        if ((item.title || "").toLowerCase().includes(lower)) return true;
    }
    return false;
}

// batch_create_tasks 单条校验
function validateTaskInput(t: Record<string, any>): string | null {
    if (!t || typeof t !== "object") return "task 不是对象";
    if (!t.title || typeof t.title !== "string") return "title 必须是非空字符串";
    if (!t.projectId || typeof t.projectId !== "string") return "projectId 必须是非空字符串";
    if (t.priority !== undefined && !PRIORITY_VALUES.has(t.priority)) {
        return `priority 必须是 0/1/3/5 之一，收到: ${t.priority}`;
    }
    if (t.dueDate !== undefined) {
        if (typeof t.dueDate !== "string" || !parseDidaDate(t.dueDate)) {
            return `dueDate 必须是合法 ISO 时间字符串，收到: ${t.dueDate}`;
        }
    }
    return null;
}

// 拿到所有未关闭项目下的所有任务（N+1 串行调用）
// 单个项目失败不影响其他项目（per-project try/catch 隔离）
async function getAllProjectsWithTasks(): Promise<Task[]> {
    const projResp: AxiosResponse<ProjectListResponse | Project[]> = await dida365Api.get("/project");
    // dida365 /project 直接返回数组（不是 {projects: [...]}，跟 ListResponse 类型描述有出入）
    const projects: Project[] = Array.isArray(projResp.data)
        ? (projResp.data as Project[])
        : ((projResp.data as ProjectListResponse).projects || []);
    const allTasks: Task[] = [];
    for (const p of projects) {
        if (!p.id || p.closed === true) continue;
        try {
            const r: AxiosResponse = await dida365Api.get(`/project/${p.id}/data`);
            const tasks = (r.data?.tasks as Task[]) || [];
            allTasks.push(...tasks);
        } catch (e) {
            // 单个项目失败：用 stderr 记录（不影响整体）
            console.error(`[getAllProjectsWithTasks] project ${p.id} fetch failed:`, e instanceof Error ? e.message : e);
        }
    }
    return allTasks;
}

// 启动服务器
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("滴答清单 MCP 服务已启动");
}

main().catch((error) => {
    console.error("服务启动失败:", error);
    process.exit(1);
});