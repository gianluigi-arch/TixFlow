export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'TixFlow API',
    version: '1.0.0',
    description:
      'REST API for TixFlow — Concurrent Campus Event Ticketing & QR Access System (Auth, RBAC, Events, Transactional Booking & QR Check-in).',
  },
  servers: [
    {
      url: 'http://localhost:4000',
      description: 'Local development server',
    },
  ],
  tags: [
    { name: 'Health', description: 'Service health check' },
    { name: 'Auth', description: 'Cookie-based JWT authentication and session management' },
    { name: 'Events', description: 'Campus events and ticket tier management' },
    { name: 'Admin', description: 'SUPER_ADMIN organizer management and role-scoped payment reconciliation monitor' },
    { name: 'Gate Scanner', description: 'Time-limited temporary gate scanner access codes and device sessions' },
    { name: 'Orders', description: 'Checkout seat-hold orders and Midtrans Snap payment gateway' },
    { name: 'Tickets', description: 'Transactional ticket booking and atomic QR check-in' },
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'tixflow_token',
        description: 'HTTP-only JWT session cookie issued on /api/auth/register or /api/auth/login',
      },
      scannerCookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'tixflow_scanner_token',
        description: 'HTTP-only opaque device session cookie issued on POST /api/gate/redeem',
      },
    },
    schemas: {
      Role: {
        type: 'string',
        enum: ['PARTICIPANT', 'PANITIA', 'SUPER_ADMIN'],
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Budi Santoso' },
          email: { type: 'string', format: 'email', example: 'budi@kampus.ac.id' },
          role: { $ref: '#/components/schemas/Role' },
          createdAt: { type: 'string', format: 'date-time' },
        },
        required: ['id', 'name', 'email', 'role', 'createdAt'],
      },
      UserSummary: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Panitia BEM' },
          email: { type: 'string', format: 'email', example: 'panitia@kampus.ac.id' },
        },
        required: ['id', 'name', 'email'],
      },
      TicketTier: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          eventId: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Early Bird' },
          price: { type: 'integer', minimum: 0, example: 50000 },
          totalQuota: { type: 'integer', minimum: 1, example: 100 },
          remainingQuota: { type: 'integer', minimum: 0, example: 100 },
        },
        required: ['id', 'eventId', 'name', 'price', 'totalQuota', 'remainingQuota'],
      },
      Event: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          title: { type: 'string', example: 'TechFest Kampus 2026' },
          description: {
            type: 'string',
            example: 'Seminar nasional teknologi dan workshop rekayasa perangkat lunak.',
          },
          eventDate: { type: 'string', format: 'date-time' },
          location: { type: 'string', example: 'Auditorium Utama Gedung A' },
          createdBy: { type: 'string', format: 'uuid' },
          creator: { $ref: '#/components/schemas/UserSummary' },
          ticketTiers: {
            type: 'array',
            items: { $ref: '#/components/schemas/TicketTier' },
          },
        },
        required: ['id', 'title', 'description', 'eventDate', 'location', 'createdBy'],
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100, example: 'Budi Santoso' },
          email: { type: 'string', format: 'email', example: 'budi@kampus.ac.id' },
          password: { type: 'string', minLength: 8, maxLength: 72, example: 'password123' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'budi@kampus.ac.id' },
          password: { type: 'string', minLength: 1, example: 'password123' },
        },
      },
      CreateEventRequest: {
        type: 'object',
        required: ['title', 'description', 'eventDate', 'location'],
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 200, example: 'TechFest Kampus 2026' },
          description: {
            type: 'string',
            minLength: 10,
            maxLength: 5000,
            example: 'Seminar nasional teknologi dan workshop rekayasa perangkat lunak.',
          },
          eventDate: {
            type: 'string',
            format: 'date-time',
            example: '2026-12-10T09:00:00.000Z',
          },
          location: {
            type: 'string',
            minLength: 2,
            maxLength: 255,
            example: 'Auditorium Utama Gedung A',
          },
        },
      },
      CreateTierRequest: {
        type: 'object',
        required: ['name', 'price', 'totalQuota'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100, example: 'VIP Pass' },
          price: { type: 'integer', minimum: 0, example: 150000 },
          totalQuota: { type: 'integer', minimum: 1, example: 50 },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              user: { $ref: '#/components/schemas/User' },
            },
            required: ['user'],
          },
        },
        required: ['status', 'data'],
      },
      MessageResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          message: { type: 'string', example: 'Logged out successfully' },
        },
        required: ['status', 'message'],
      },
      EventsListResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              events: {
                type: 'array',
                items: { $ref: '#/components/schemas/Event' },
              },
            },
            required: ['events'],
          },
        },
        required: ['status', 'data'],
      },
      EventResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              event: { $ref: '#/components/schemas/Event' },
            },
            required: ['event'],
          },
        },
        required: ['status', 'data'],
      },
      TierResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              tier: { $ref: '#/components/schemas/TicketTier' },
            },
            required: ['tier'],
          },
        },
        required: ['status', 'data'],
      },
      TicketStatus: {
        type: 'string',
        enum: ['VALID', 'USED', 'CANCELLED'],
      },
      Ticket: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          ticketCode: { type: 'string', format: 'uuid' },
          userId: { type: 'string', format: 'uuid' },
          tierId: { type: 'string', format: 'uuid' },
          seatNumber: { type: 'string', nullable: true, example: 'A2-03' },
          status: { $ref: '#/components/schemas/TicketStatus' },
          checkedInAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          tier: { $ref: '#/components/schemas/TicketTier' },
        },
        required: ['id', 'ticketCode', 'userId', 'tierId', 'status', 'createdAt'],
      },
      BookTicketRequest: {
        type: 'object',
        required: ['tierId'],
        properties: {
          tierId: {
            type: 'string',
            format: 'uuid',
            example: '44444444-4444-4444-8444-444444444444',
          },
          seatNumber: {
            type: 'string',
            example: 'A2-03',
            description: 'Optional stadium seat code (World Tour concerts)',
          },
        },
      },
      CheckinTicketRequest: {
        type: 'object',
        required: ['ticketCode'],
        properties: {
          ticketCode: {
            type: 'string',
            format: 'uuid',
            example: '66666666-6666-4666-8666-666666666666',
          },
        },
      },
      TicketResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              ticket: { $ref: '#/components/schemas/Ticket' },
            },
            required: ['ticket'],
          },
        },
        required: ['status', 'data'],
      },
      TicketsListResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              tickets: {
                type: 'array',
                items: { $ref: '#/components/schemas/Ticket' },
              },
            },
            required: ['tickets'],
          },
        },
        required: ['status', 'data'],
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'error' },
          message: { type: 'string', example: 'Error description' },
        },
        required: ['status', 'message'],
      },
      ValidationErrorResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'error' },
          message: { type: 'string', example: 'Validation failed' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string', example: 'body.email' },
                message: { type: 'string', example: 'Invalid email address' },
              },
              required: ['field', 'message'],
            },
          },
        },
        required: ['status', 'message', 'errors'],
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Service health check',
        responses: {
          '200': {
            description: 'Backend API is healthy',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    service: { type: 'string', example: 'tixflow-backend' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new PARTICIPANT account',
        description:
          'Creates a new user with role forced to PARTICIPANT and sets an HTTP-only JWT cookie.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RegisterRequest' },
            },
          },
        },
        responses: {
          '201': {
            description: 'User registered and session cookie set',
            headers: {
              'Set-Cookie': {
                description: 'HTTP-only JWT cookie (tixflow_token)',
                schema: { type: 'string' },
              },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          '400': {
            description: 'Validation failed',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationErrorResponse' },
              },
            },
          },
          '409': {
            description: 'Email already registered',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '429': {
            description: 'Too many authentication attempts',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate user and set HTTP-only JWT cookie',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Login successful and session cookie set',
            headers: {
              'Set-Cookie': {
                description: 'HTTP-only JWT cookie (tixflow_token)',
                schema: { type: 'string' },
              },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          '400': {
            description: 'Validation failed',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationErrorResponse' },
              },
            },
          },
          '401': {
            description: 'Invalid credentials',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '429': {
            description: 'Too many authentication attempts',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Clear active session cookie',
        responses: {
          '200': {
            description: 'Logged out successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/MessageResponse' },
              },
            },
          },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get authenticated user profile',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': {
            description: 'Authenticated user profile',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          '401': {
            description: 'Missing or invalid authentication cookie',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/events': {
      get: {
        tags: ['Events'],
        summary: 'List all events with ticket tiers (Public)',
        responses: {
          '200': {
            description: 'List of events',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/EventsListResponse' },
              },
            },
          },
        },
      },
      post: {
        tags: ['Events'],
        summary: 'Create a new event and assign/create its Admin Event atomically (SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateEventRequest' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Event created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/EventResponse' },
              },
            },
          },
          '400': {
            description: 'Validation failed',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationErrorResponse' },
              },
            },
          },
          '401': {
            description: 'Authentication required',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '403': {
            description: 'Forbidden: requires PANITIA role',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/events/managed': {
      get: {
        tags: ['Events'],
        summary: 'List events owned by the authenticated promoter (PANITIA only)',
        description: 'Server-filtered to events where createdBy matches the authenticated PANITIA user. Public catalog remains available on GET /api/events.',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': {
            description: 'List of events owned by the authenticated PANITIA user',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/EventsListResponse' },
              },
            },
          },
          '401': {
            description: 'Authentication required',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '403': {
            description: 'Forbidden: requires PANITIA role',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/events/{id}/seats': {
      get: {
        tags: ['Events'],
        summary: 'List booked seats for an event (Public)',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'Event UUID',
          },
        ],
        responses: {
          '200': {
            description: 'Booked seat numbers grouped by tier',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        eventId: { type: 'string', format: 'uuid' },
                        bookedSeats: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              tierId: { type: 'string', format: 'uuid' },
                              seatNumber: { type: 'string', example: 'A2-03' },
                            },
                            required: ['tierId', 'seatNumber'],
                          },
                        },
                      },
                      required: ['eventId', 'bookedSeats'],
                    },
                  },
                  required: ['status', 'data'],
                },
              },
            },
          },
          '404': {
            description: 'Event not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/events/{id}': {
      get: {
        tags: ['Events'],
        summary: 'Get event details by ID (Public)',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'Event UUID',
          },
        ],
        responses: {
          '200': {
            description: 'Event details',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/EventResponse' },
              },
            },
          },
          '400': {
            description: 'Invalid UUID format',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationErrorResponse' },
              },
            },
          },
          '404': {
            description: 'Event not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/events/{id}/tiers': {
      post: {
        tags: ['Events'],
        summary: 'Add a ticket tier to an owned event (PANITIA owner only)',
        description: 'Requires PANITIA role and event ownership (Event.createdBy). For seated stadium events, adding tiers is locked after the first order or ticket exists and capped at 3 tiers.',
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'Event UUID',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateTierRequest' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Ticket tier created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TierResponse' },
              },
            },
          },
          '400': {
            description: 'Validation failed',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationErrorResponse' },
              },
            },
          },
          '401': {
            description: 'Authentication required',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '403': {
            description: 'Forbidden: requires PANITIA role and event ownership',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '404': {
            description: 'Event not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '409': {
            description: 'Seated event layout is locked after first reservation/ticket or max 3 tiers reached',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/tickets/book': {
      post: {
        tags: ['Tickets'],
        deprecated: true,
        summary: 'Retired direct booking: use the order checkout lifecycle',
        security: [{ cookieAuth: [] }],
        responses: {
          '410': { description: 'Direct ticket issuance is disabled; use /api/orders' },
          '401': { description: 'Authentication required' },
          '403': { description: 'Participant role required' },
        },
      },
    },
    '/api/tickets/my': {
      get: {
        tags: ['Tickets'],
        summary: 'List tickets owned by the authenticated participant (PARTICIPANT only)',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': {
            description: 'Participant tickets list',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TicketsListResponse' },
              },
            },
          },
          '401': {
            description: 'Authentication required',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '403': {
            description: 'Forbidden: requires PARTICIPANT role',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/tickets/checkin': {
      post: {
        tags: ['Tickets'],
        summary: 'Validate and check in a ticket QR code atomically (PANITIA event owner only)',
        description: 'Scoped to tickets belonging to events owned by the authenticated PANITIA user (Event.createdBy). Foreign tickets are not mutated and return 404 without disclosing status or attendee PII.',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CheckinTicketRequest' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Ticket checked in successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TicketResponse' },
              },
            },
          },
          '400': {
            description: 'Validation failed',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationErrorResponse' },
              },
            },
          },
          '401': {
            description: 'Authentication required',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '403': {
            description: 'Forbidden: requires PANITIA role',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '404': {
            description: 'Ticket not found or does not belong to an event owned by this PANITIA user',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '409': {
            description: 'Ticket already used or cancelled',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Create a PENDING_PAYMENT order with 10-minute seat/quota hold (PARTICIPANT only)',
        description: 'Requires Idempotency-Key per purchase intent. Same user/key/body returns the existing order (200); changed payload returns 409. Reuse the key after uncertain network responses.',
        parameters: [{ in: 'header', name: 'Idempotency-Key', required: true, schema: { type: 'string', minLength: 8, maxLength: 128, pattern: '^[A-Za-z0-9_-]+$' } }],
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/BookTicketRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'Order created and seat/quota held for 10 minutes' },
          '200': { description: 'Existing order replayed; no new hold. Order includes tickets[] and legacy ticket preview.' },
          '409': { description: 'Quota sold out or seat already booked/held' },
        },
      },
    },
    '/api/orders/my': {
      get: {
        tags: ['Orders'],
        summary: 'List orders owned by current PARTICIPANT',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'List of orders' } },
      },
    },
    '/api/orders/{id}': {
      get: {
        tags: ['Orders'],
        summary: 'Get single order details by ID',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Order details' }, '404': { description: 'Order not found' } },
      },
    },
    '/api/orders/{id}/snap-token': {
      post: {
        tags: ['Orders'],
        summary: 'Create or reuse a Midtrans Snap token aligned to the order 10-minute hold (PARTICIPANT only)',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Snap token, redirectUrl, clientKey, snapJsUrl, and expiresAt' },
          '409': { description: 'Order not pending, free order, or <20 seconds remaining' },
          '503': { description: 'Midtrans payment provider not enabled' },
        },
      },
    },
    '/api/orders/{id}/sync': {
      post: {
        tags: ['Orders'],
        summary: 'Fallback server-to-server status reconciliation with Midtrans Core Status API (PARTICIPANT only)',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Idempotently reconciled order and issued tickets[]' },
          '503': { description: 'Midtrans payment provider not enabled' },
        },
      },
    },
    '/api/webhooks/midtrans': {
      post: {
        tags: ['Orders'],
        summary: 'Midtrans server-to-server HTTP notification webhook (verified via SHA-512 signature_key)',
        description: 'Mounted ahead of productionOrigin; authenticates strictly via SHA-512 timingSafeEqual signature verification and settles atomically via reconcileOrderFromProvider.',
        responses: {
          '200': { description: 'Notification verified and reconciled idempotently' },
          '401': { description: 'Invalid or missing Midtrans signature_key' },
          '503': { description: 'Midtrans payment provider not enabled' },
        },
      },
    },
    '/api/orders/{id}/pay': {
      post: {
        tags: ['Orders'],
        summary: 'Demo settlement only: requires PAYMENT_SIMULATION=true and nonproduction environment',
        description: 'Production and default configurations return 503 without issuing tickets. No real provider settlement is implemented.',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['paymentMethod'],
                properties: {
                  paymentMethod: {
                    type: 'string',
                    enum: ['QRIS', 'VA_BCA', 'VA_MANDIRI', 'VA_BNI', 'GOPAY', 'OVO'],
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Payment confirmed and E-Ticket(s) issued (nonproduction simulation only)' },
          '409': { description: 'Order expired, cancelled, or already paid' },
          '503': { description: 'Payment settlement unavailable (default configuration or production environment)' },
        },
      },
    },
    '/api/orders/{id}/cancel': {
      post: {
        tags: ['Orders'],
        summary: 'Cancel PENDING_PAYMENT order and immediately release seat/quota',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Order cancelled and seat released' },
          '409': { description: 'Order cannot be cancelled' },
        },
      },
    },
    '/api/events/{id}/manager': {
      patch: {
        tags: ['Events'],
        summary: 'Reassign event manager (managedBy) to another active PANITIA or new account (SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Event manager updated' }, '403': { description: 'SUPER_ADMIN required' } },
      },
    },
    '/api/admin/organizers': {
      get: {
        tags: ['Admin'],
        summary: 'List all Admin Event (PANITIA) accounts and their assigned events (SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Organizer accounts list' } },
      },
    },
    '/api/admin/organizers/{id}/reset-password': {
      post: {
        tags: ['Admin'],
        summary: 'Reset Admin Event password and revoke all active sessions (SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Password reset and sessions revoked' } },
      },
    },
    '/api/admin/organizers/{id}/revoke-sessions': {
      post: {
        tags: ['Admin'],
        summary: 'Revoke all active JWT sessions for an Admin Event (SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Sessions revoked' } },
      },
    },
    '/api/admin/organizers/{id}/status': {
      patch: {
        tags: ['Admin'],
        summary: 'Activate or suspend an Admin Event account without disrupting active gate scanners (SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Organizer status updated' } },
      },
    },
    '/api/admin/payments': {
      get: {
        tags: ['Admin'],
        summary: 'List paginated payment ledger (SUPER_ADMIN full + platform fees; PANITIA own events net-only)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Paginated payment records' } },
      },
    },
    '/api/admin/payments/summary': {
      get: {
        tags: ['Admin'],
        summary: 'Aggregated payment & channel reconciliation summary (FREE, enum, OTHER)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Aggregated payment summary' } },
      },
    },
    '/api/events/{id}/scanner-codes': {
      get: {
        tags: ['Gate Scanner'],
        summary: 'List hashed scanner access codes (hints) and active device sessions for an event',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '200': { description: 'Scanner codes and sessions' } },
      },
      post: {
        tags: ['Gate Scanner'],
        summary: 'Generate a new time-limited TXF-XXXX-XXXX scanner access code (plainCode returned once)',
        security: [{ cookieAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { '201': { description: 'Scanner code created' } },
      },
    },
    '/api/events/{id}/scanner-codes/{codeId}': {
      patch: {
        tags: ['Gate Scanner'],
        summary: 'Extend or update validity window / maxDevices on a non-revoked scanner code',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Scanner code updated' } },
      },
    },
    '/api/events/{id}/scanner-codes/{codeId}/revoke': {
      post: {
        tags: ['Gate Scanner'],
        summary: 'Revoke a scanner access code and cascade-revoke all its active device sessions',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Scanner code and sessions revoked' } },
      },
    },
    '/api/events/{id}/scanner-sessions/{sessionId}/revoke': {
      post: {
        tags: ['Gate Scanner'],
        summary: 'Revoke a single gate staff device session without affecting other staff',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Device session revoked' } },
      },
    },
    '/api/gate/redeem': {
      post: {
        tags: ['Gate Scanner'],
        summary: 'Redeem temporary scanner code + staffName to start a device-scoped scanner session',
        responses: {
          '200': { description: 'Scanner session started (tixflow_scanner_token cookie set)' },
          '401': { description: 'Invalid or revoked code' },
          '403': { description: 'Code not yet active or expired' },
          '409': { description: 'maxDevices limit reached' },
        },
      },
    },
    '/api/gate/session': {
      get: {
        tags: ['Gate Scanner'],
        summary: 'Validate active gate scanner session cookie against DB and time window',
        security: [{ scannerCookieAuth: [] }],
        responses: { '200': { description: 'Active scanner session' }, '401': { description: 'Expired or revoked' } },
      },
    },
    '/api/gate/logout': {
      post: {
        tags: ['Gate Scanner'],
        summary: 'Revoke active scanner device session and clear scanner cookie',
        responses: { '200': { description: 'Scanner session closed' } },
      },
    },
  },
} as const;
