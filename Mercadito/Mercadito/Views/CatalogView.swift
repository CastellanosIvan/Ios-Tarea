import SwiftUI

enum CatalogSortOption: String, CaseIterable {
    case featured = "Destacados"
    case priceAsc = "Menor precio"
    case priceDesc = "Mayor precio"
    case rating = "Mejor valorados"
}

struct CatalogView: View {
    @Environment(CartStore.self) private var store
    @State private var search = ""
    @State private var category = "Todas"
    @State private var sort: CatalogSortOption = .featured

    private var categories: [String] { ["Todas"] + Set(store.products.map(\.category)).sorted() }

    private var filtered: [Product] {
        var list = store.products.filter {
            (category == "Todas" || $0.category == category) &&
            (search.isEmpty ||
             $0.title.localizedCaseInsensitiveContains(search) ||
             $0.effectiveBarcode.localizedCaseInsensitiveContains(search))
        }
        switch sort {
        case .featured: break
        case .priceAsc: list.sort { $0.price < $1.price }
        case .priceDesc: list.sort { $0.price > $1.price }
        case .rating: list.sort { ($0.rating?.rate ?? 0) > ($1.rating?.rate ?? 0) }
        }
        return list
    }

    var body: some View {
        NavigationStack {
            Group {
                if store.isLoading && store.products.isEmpty {
                    ProgressView("Cargando catálogo…")
                } else if let err = store.errorMessage, store.products.isEmpty {
                    ContentUnavailableView("Sin conexión", systemImage: "wifi.slash", description: Text(err))
                } else {
                    ScrollView {
                        HStack {
                            Picker("Categoría", selection: $category) {
                                ForEach(categories, id: \.self) { Text(localizedCategory($0)) }
                            }
                            .pickerStyle(.menu)

                            Spacer()

                            Picker("Ordenar", selection: $sort) {
                                ForEach(CatalogSortOption.allCases, id: \.self) { Text($0.rawValue) }
                            }
                            .pickerStyle(.menu)
                        }
                        .padding(.horizontal)

                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 160), spacing: 12)], spacing: 12) {
                            ForEach(filtered) { product in
                                NavigationLink(value: product) { ProductCard(product: product) }
                                    .buttonStyle(.plain)
                            }
                        }
                        .padding()
                    }
                    .refreshable { await store.loadProducts() }
                }
            }
            .navigationTitle("Mercadito")
            .searchable(text: $search, prompt: "Buscar por nombre o código")
            .navigationDestination(for: Product.self) { ProductDetailView(product: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Text("1 USD = \(store.usdToMXN, specifier: "%.2f") MXN")
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
            .task { if store.products.isEmpty { await store.loadProducts() } }
        }
    }

    private func localizedCategory(_ raw: String) -> String {
        switch raw {
        case "Todas": "Todas"
        case "men's clothing": "Hombre"
        case "women's clothing": "Mujer"
        case "jewelery": "Joyería & Hogar"
        case "electronics": "Tecnología"
        case "abarrotes": "Abarrotes"
        default: raw.capitalized
        }
    }
}

struct ProductCard: View {
    @Environment(CartStore.self) private var store
    let product: Product
    @State private var quickAdded = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            AsyncImage(url: product.image) { img in
                img.resizable().scaledToFit()
            } placeholder: { ProgressView() }
            .frame(height: 130)
            .frame(maxWidth: .infinity)
            .padding(8)
            .background(Color(uiColor: .systemBackground), in: .rect(cornerRadius: 12))

            Text(product.title)
                .font(.subheadline.weight(.medium))
                .lineLimit(2)
                .foregroundStyle(.primary)

            HStack {
                Text(store.mxn(product.price).mxnText)
                    .font(.subheadline.bold())
                    .foregroundStyle(.primary)
                Spacer()
                Button {
                    store.add(product)
                    quickAdded = true
                    Task {
                        try? await Task.sleep(for: .seconds(1))
                        quickAdded = false
                    }
                } label: {
                    Image(systemName: quickAdded ? "checkmark" : "plus")
                        .font(.caption.weight(.semibold))
                        .padding(6)
                        .background(Color.primary.opacity(0.08), in: .circle)
                        .foregroundStyle(.primary)
                }
                .sensoryFeedback(.impact(weight: .light), trigger: quickAdded)
            }
        }
        .padding(12)
        .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 16))
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(Color.primary.opacity(0.06), lineWidth: 1)
        )
    }
}

struct ProductDetailView: View {
    @Environment(CartStore.self) private var store
    @Environment(MotionManager.self) private var motion
    let product: Product

    @State private var quantity = 1
    @State private var added = false
    @State private var dragTilt: CGSize = .zero
    @State private var qrImage: UIImage?
    @State private var shareCardImage: UIImage?
    @State private var copiedLink = false
    @State private var sensorFeedback: String?
    @State private var lastTiltAction = Date.distantPast

    private var tiltX: Double {
        (motion.roll * 0.4) + Double(dragTilt.width / 160)
    }
    private var tiltY: Double {
        (-(motion.pitch - 0.6) * 0.3) - Double(dragTilt.height / 160)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // Efecto 3D con el GIROSCOPIO (y gesto táctil en simulador)
                AsyncImage(url: product.image) { img in
                    img.resizable().scaledToFit()
                } placeholder: { ProgressView() }
                .frame(height: 260)
                .frame(maxWidth: .infinity)
                .padding()
                .background(Color(uiColor: .systemBackground), in: .rect(cornerRadius: 24))
                .shadow(color: .black.opacity(0.12), radius: 14,
                        x: CGFloat(tiltX * 24), y: CGFloat(tiltY * 24))
                .rotation3DEffect(.radians(tiltX), axis: (x: 0, y: 1, z: 0))
                .rotation3DEffect(.radians(tiltY), axis: (x: 1, y: 0, z: 0))
                .animation(.easeOut(duration: 0.12), value: tiltX)
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { value in dragTilt = value.translation }
                        .onEnded { _ in withAnimation(.spring()) { dragTilt = .zero } }
                )

                Text("Inclina tu iPhone o arrastra la tarjeta para ver el producto en 3D")
                    .font(.caption).foregroundStyle(.secondary)

                Text(product.title).font(.title2.bold())
                if let r = product.rating {
                    Label("\(r.rate, specifier: "%.1f") (\(r.count) reseñas)", systemImage: "star.fill")
                        .foregroundStyle(.secondary)
                }

                HStack(alignment: .firstTextBaseline) {
                    Text(store.mxn(product.price).mxnText).font(.title.bold()).foregroundStyle(.primary)
                    Spacer()
                    Text("US$\(product.price, specifier: "%.2f")")
                        .font(.caption).foregroundStyle(.secondary)
                }

                Text(product.description).foregroundStyle(.secondary).font(.callout)

                Stepper("Cantidad: \(quantity)", value: $quantity, in: 1...20)
                    .padding(.vertical, 4)

                // MARK: Sensores de movimiento dentro del producto
                VStack(alignment: .leading, spacing: 10) {
                    Label("Sensores del dispositivo", systemImage: "iphone.radiowaves.left.and.right")
                        .font(.subheadline.weight(.semibold))

                    HStack(spacing: 8) {
                        Button {
                            triggerShakeAdd()
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "waveform.path")
                                Text("Agitar: +1")
                                    .lineLimit(1)
                            }
                            .font(.caption.weight(.medium))
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)

                        HStack(spacing: 6) {
                            Image(systemName: "gyroscope")
                            Text("Inclinar:")
                                .lineLimit(1)
                            Button("-") { triggerTiltQuantity(-1) }
                                .buttonStyle(.bordered)
                            Button("+") { triggerTiltQuantity(1) }
                                .buttonStyle(.bordered)
                        }
                        .font(.caption.weight(.medium))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(Color(uiColor: .tertiarySystemGroupedBackground), in: .rect(cornerRadius: 8))
                    }

                    Text("Sacude el iPhone para agregar 1 unidad al carrito o inclínalo izquierda/derecha para ajustar la cantidad.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if let sensorFeedback {
                        Text(sensorFeedback)
                            .font(.caption.weight(.medium))
                            .foregroundStyle(.primary)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .frame(maxWidth: .infinity)
                            .background(Color.primary.opacity(0.08), in: .rect(cornerRadius: 8))
                    }
                }
                .padding()
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 18))
                .overlay(
                    RoundedRectangle(cornerRadius: 18)
                        .stroke(Color.primary.opacity(0.08), lineWidth: 1)
                )

                // MARK: Código QR único del producto
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Label("Código QR", systemImage: "qrcode")
                            .font(.headline)
                        Spacer()
                        Text("REF #\(product.id)")
                            .font(.caption.monospaced())
                            .foregroundStyle(.secondary)
                    }

                    Text("Escanea este código QR desde la pestaña Escanear o con la cámara de otro iPhone para abrir o agregar este producto.")
                        .font(.caption)
                        .foregroundStyle(.secondary)

                    if let qrImage {
                        HStack(spacing: 14) {
                            Image(uiImage: qrImage)
                                .interpolation(.none)
                                .resizable()
                                .scaledToFit()
                                .frame(width: 120, height: 120)
                                .clipShape(.rect(cornerRadius: 10))
                                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.primary.opacity(0.12)))

                            VStack(alignment: .leading, spacing: 4) {
                                Text(product.title)
                                    .font(.caption.weight(.semibold))
                                    .lineLimit(2)
                                Text(product.qrDeepLinkURL.absoluteString)
                                    .font(.caption2.monospaced())
                                    .foregroundStyle(.secondary)
                                    .lineLimit(2)
                            }
                        }
                    }

                    // Acciones para compartir (Tarjeta QR + Enlace directo)
                    HStack(spacing: 10) {
                        if let shareCardImage {
                            ShareLink(
                                item: Image(uiImage: shareCardImage),
                                preview: SharePreview("\(product.title) — QR Mercadito", image: Image(uiImage: shareCardImage))
                            ) {
                                Label("Compartir tarjeta QR", systemImage: "qrcode.viewfinder")
                                    .font(.caption.weight(.semibold))
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.bordered)
                        }

                        ShareLink(
                            item: product.qrDeepLinkURL,
                            subject: Text(product.title),
                            message: Text("Mira \(product.title) (\(store.mxn(product.price).mxnText)) en Mercadito")
                        ) {
                            Label("Compartir enlace", systemImage: "square.and.arrow.up")
                                .font(.caption.weight(.semibold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                    }

                    Button {
                        UIPasteboard.general.string = product.qrDeepLinkURL.absoluteString
                        copiedLink = true
                        Task {
                            try? await Task.sleep(for: .seconds(2))
                            copiedLink = false
                        }
                    } label: {
                        Label(copiedLink ? "Enlace copiado" : "Copiar enlace mercadito://",
                              systemImage: copiedLink ? "checkmark" : "doc.on.doc")
                            .font(.caption)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(.secondary)
                }
                .padding()
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 18))
                .overlay(
                    RoundedRectangle(cornerRadius: 18)
                        .stroke(Color.primary.opacity(0.08), lineWidth: 1)
                )
            }
            .padding()
        }
        .safeAreaInset(edge: .bottom) {
            Button {
                store.add(product, quantity: quantity)
                added = true
                Task {
                    try? await Task.sleep(for: .seconds(2))
                    added = false
                }
            } label: {
                Label(added ? "¡Agregado al carrito!" : "Agregar \(quantity > 1 ? "\(quantity) " : "")al carrito",
                      systemImage: added ? "checkmark" : "cart.badge.plus")
                    .font(.headline)
                    .foregroundStyle(Color(uiColor: .systemBackground))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(Color.primary, in: .rect(cornerRadius: 14))
            }
            .buttonStyle(.plain)
            .padding()
            .background(.ultraThinMaterial)
            .sensoryFeedback(.success, trigger: added)
        }
        .task(id: product.id) {
            generateProductCodes()
        }
        .onChange(of: motion.shakeCount) {
            triggerShakeAdd()
        }
        .onChange(of: motion.roll) { _, newRoll in
            guard Date.now.timeIntervalSince(lastTiltAction) > 0.85 else { return }
            if newRoll > 0.65 {
                lastTiltAction = .now
                triggerTiltQuantity(1)
            } else if newRoll < -0.65 {
                lastTiltAction = .now
                triggerTiltQuantity(-1)
            }
        }
        .sensoryFeedback(.impact(weight: .medium), trigger: quantity)
    }

    private func triggerShakeAdd() {
        store.add(product, quantity: 1)
        added = true
        showSensorFeedback("Sacudida detectada · +1 agregado al carrito")
        Task {
            try? await Task.sleep(for: .seconds(2))
            added = false
        }
    }

    private func triggerTiltQuantity(_ delta: Int) {
        let next = min(20, max(1, quantity + delta))
        guard next != quantity else { return }
        quantity = next
        showSensorFeedback(delta > 0 ? "Inclinación derecha · Cantidad: \(next)" : "Inclinación izquierda · Cantidad: \(next)")
    }

    private func showSensorFeedback(_ text: String) {
        withAnimation { sensorFeedback = text }
        Task {
            try? await Task.sleep(for: .seconds(2.2))
            if sensorFeedback == text {
                withAnimation { sensorFeedback = nil }
            }
        }
    }

    @MainActor
    private func generateProductCodes() {
        let qrPayload = product.qrDeepLinkURL.absoluteString
        let qr = CodeGenerator.generateQRImage(from: qrPayload, size: 220)
        qrImage = qr
        shareCardImage = renderShareCard(qr: qr)
    }

    @MainActor
    private func renderShareCard(qr: UIImage?) -> UIImage? {
        let cardView = VStack(spacing: 14) {
            Text("MERCADITO")
                .font(.caption.weight(.bold))
                .tracking(3)
                .foregroundStyle(.secondary)
            Text(product.title)
                .font(.headline)
                .multilineTextAlignment(.center)
                .foregroundStyle(.black)
                .lineLimit(2)
            Text(store.mxn(product.price).mxnText)
                .font(.title2.bold())
                .foregroundStyle(.black)

            if let qr {
                Image(uiImage: qr)
                    .interpolation(.none)
                    .resizable()
                    .scaledToFit()
                    .frame(width: 190, height: 190)
            }

            Text("REF #\(product.id)")
                .font(.caption.monospaced())
                .foregroundStyle(.gray)
            Text("Escanea este código QR en Mercadito iPhone")
                .font(.caption2)
                .foregroundStyle(.gray)
        }
        .padding(24)
        .frame(width: 340)
        .background(Color.white)
        .clipShape(.rect(cornerRadius: 20))

        let renderer = ImageRenderer(content: cardView)
        renderer.scale = 3.0
        return renderer.uiImage
    }
}
