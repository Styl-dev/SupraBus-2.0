export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'DUPLICATE_ENTRY'
  | 'CONFLICT'
  | 'DRIVER_UNAVAILABLE'
  | 'BUS_UNAVAILABLE'
  | 'CAPACITY_EXCEEDED'
  | 'CERTIFICATION_EXPIRED'
  | 'LICENSE_EXPIRED'
  | 'INVOICE_ALREADY_PAID'
  | 'CANNOT_DELETE_WITH_PAYMENTS'
  | 'CANNOT_DELETE_ACTIVE'
  | 'SEQUENTIAL_NUMBER_ERROR'
  | 'FILE_TOO_LARGE'
  | 'INVALID_FILE_TYPE'
  | 'RATE_LIMIT_EXCEEDED'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    public message: string,
    public statusCode: number = 400,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    return new AppError(code, message, 400, details);
  }

  static unauthorized(message = 'Unauthorized') {
    return new AppError('UNAUTHORIZED', message, 401);
  }

  static forbidden(message = 'Forbidden') {
    return new AppError('FORBIDDEN', message, 403);
  }

  static notFound(resource = 'Resource') {
    return new AppError('NOT_FOUND', `${resource} not found`, 404);
  }

  static conflict(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    return new AppError(code, message, 409, details);
  }

  static driverUnavailable(driverId: number, conflictingTripId: number) {
    return new AppError(
      'DRIVER_UNAVAILABLE',
      'Driver has a conflicting trip scheduled',
      409,
      { driverId, conflictingTripId }
    );
  }

  static busUnavailable(busId: number, reason: string) {
    return new AppError('BUS_UNAVAILABLE', `Bus is unavailable: ${reason}`, 409, {
      busId,
    });
  }

  static capacityExceeded(passengers: number, capacity: number) {
    return new AppError(
      'CAPACITY_EXCEEDED',
      `Passenger count (${passengers}) exceeds bus capacity (${capacity})`,
      400,
      { passengers, capacity }
    );
  }

  static certificationExpired(employeeId: number, certificationType: string) {
    return new AppError(
      'CERTIFICATION_EXPIRED',
      `Employee certification "${certificationType}" has expired`,
      400,
      { employeeId, certificationType }
    );
  }

  static licenseExpired(busId: number, licenseType: string) {
    return new AppError(
      'LICENSE_EXPIRED',
      `Bus license "${licenseType}" has expired`,
      400,
      { busId, licenseType }
    );
  }

  static invoiceAlreadyPaid(invoiceId: number) {
    return new AppError(
      'INVOICE_ALREADY_PAID',
      'Cannot modify a paid invoice',
      400,
      { invoiceId }
    );
  }

  static cannotDeleteWithPayments(entityType: string, entityId: number) {
    return new AppError(
      'CANNOT_DELETE_WITH_PAYMENTS',
      `Cannot delete ${entityType} with existing payments`,
      400,
      { entityType, entityId }
    );
  }

  static cannotDeleteActive(entityType: string) {
    return new AppError(
      'CANNOT_DELETE_ACTIVE',
      `Cannot delete active ${entityType}`,
      400,
      { entityType }
    );
  }
}
